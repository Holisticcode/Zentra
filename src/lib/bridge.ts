// The link with Taskboard (the other app on this server) for shared project issues.
// Neither app copies the other's data: whoever owns a project keeps its issues, and the other app asks for them
// on behalf of its signed-in user (identified by email). Every call is signed with ISSUES_LINK_KEY, the same
// secret in both apps (HMAC-SHA256 over "<unix time>.<payload>", accepted for 5 minutes).
//
// Zentra answers at  POST /api/bridge/taskboard/<op>   Taskboard answers at  POST /api/public/zentra/<op>
// Ops (each app answers all of them about the projects it owns, or the users it has):
//   whois {email}                          -> { exists, name }
//   shared-with {email}                    -> { shares: [{ id, status, project, code, company, invitedBy, at }] }
//   respond {email, name, shareId, accept} -> { ok }
//   board {email, shareId, show}           -> the board (see lib/issues board())
//   issue {email, shareId, action, id?, data?}  action: add | update | delete | comment | events
//   notify {email, title, body, link}      -> { ok }   (the user's own app shows it in their notifications)
import crypto from "crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { asPlatform, db, schema, withTenant } from "@/db";
import { HttpError } from "./errors";
import * as issues from "./issues";

const SH = schema.issueShares;
const key = () => process.env.ISSUES_LINK_KEY ?? "";
const base = () => (process.env.TASKBOARD_URL ?? "").replace(/\/+$/, "");
export const bridgeOn = () => key().length >= 32 && /^https?:\/\//.test(base());

const hmac = (data: string) => crypto.createHmac("sha256", key()).update(data, "utf8").digest("hex");
const same = (a: string, b: string) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

// ------------------------------------------------------------------ calling Taskboard
async function call<T = Record<string, unknown>>(op: string, body: Record<string, unknown>): Promise<T> {
  if (!bridgeOn()) throw new HttpError(503, "The link with Taskboard isn't set up on this server.");
  const payload = JSON.stringify(body), t = Math.floor(Date.now() / 1000);
  let r: Response;
  try {
    r = await fetch(`${base()}/api/public/zentra/${op}`, {
      method: "POST", signal: AbortSignal.timeout(15000),
      headers: { "content-type": "application/json", "x-link-sig": `t=${t},v1=${hmac(`${t}.${payload}`)}` },
      body: JSON.stringify({ payload }),
    });
  } catch { throw new HttpError(502, "Taskboard didn't answer. Try again in a minute."); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new HttpError(r.status === 404 ? 404 : r.status === 403 ? 403 : r.status === 400 ? 400 : 502, (j as { error?: string; message?: string }).error ?? (j as { message?: string }).message ?? `Taskboard answered ${r.status}.`);
  return j as T;
}

export const tb = {
  whois: (email: string) => call<{ exists: boolean; name?: string }>("whois", { email }),
  sharedWith: (email: string) => call<{ shares: SharedRow[] }>("shared-with", { email }),
  respond: (email: string, name: string, shareId: string, accept: boolean) => call("respond", { email, name, shareId, accept }),
  board: (email: string, shareId: string, show: string) => call("board", { email, shareId, show }),
  issue: (email: string, shareId: string, action: string, id: string | null, data: unknown) => call("issue", { email, shareId, action, id, data }),
  notify: (email: string, title: string, body: string | null, link: string | null) => call("notify", { email, title, body, link }),
};
export type SharedRow = { id: string; status: string; project: string; code: string | null; company: string; invitedBy: string; at: string };

// Changes on a Zentra project shared with a Taskboard user reach them through Taskboard.
issues.setBridgeNotify(async (s, n) => {
  if (!bridgeOn()) return;
  await tb.notify(s.email, n.title, n.body ?? null, `zentra:${s.id}`).catch(() => {});
});

// ------------------------------------------------------------------ answering Taskboard
export function verify(sig: string | null, payload: unknown): Record<string, unknown> {
  if (!bridgeOn()) throw new HttpError(503, "not linked");
  const m = String(sig ?? "").match(/^t=(\d+),v1=([a-f0-9]{64})$/);
  if (typeof payload !== "string" || !m || Math.abs(Date.now() / 1000 - Number(m[1])) > 300 || !same(m[2], hmac(`${m[1]}.${payload}`)))
    throw new HttpError(401, "bad signature");
  try { return JSON.parse(payload); } catch { throw new HttpError(400, "bad payload"); }
}

const email = (v: unknown) => {
  const e = String(v ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, "bad email");
  return e;
};

/** A Zentra project's share for a Taskboard user, checked against their email. */
async function tbShare(mail: string, shareId: unknown, statuses = ["accepted"]) {
  const [s] = await asPlatform(() => db.select().from(SH).where(and(eq(SH.id, String(shareId ?? "")), eq(SH.app, "taskboard"),
    sql`lower(${SH.email}) = ${mail}`, inArray(SH.status, statuses))));
  if (!s) throw new HttpError(404, "That project isn't shared with you (any more).");
  return s;
}

export async function answer(op: string, b: Record<string, unknown>) {
  switch (op) {
    case "whois": {
      const u = await issues.zentraUserByEmail(email(b.email));
      return { exists: !!u, name: u?.name ?? null };
    }
    case "shared-with": {
      const mail = email(b.email);
      const rows = await asPlatform(() => db.select({ s: SH, project: schema.projects.name, code: schema.projects.code, company: schema.tenants.name })
        .from(SH).innerJoin(schema.projects, and(eq(schema.projects.id, SH.projectId), eq(schema.projects.tenantId, SH.tenantId)))
        .innerJoin(schema.tenants, eq(schema.tenants.id, SH.tenantId))
        .where(and(eq(SH.app, "taskboard"), sql`lower(${SH.email}) = ${mail}`, inArray(SH.status, ["pending", "accepted"]))));
      return { shares: rows.map((r) => ({ id: r.s.id, status: r.s.status, project: r.project, code: r.code, company: r.company, invitedBy: r.s.invitedByName, at: r.s.createdAt.toISOString() })) };
    }
    case "respond": {
      const mail = email(b.email);
      const s = await tbShare(mail, b.shareId, ["pending"]);
      const name = String(b.name ?? "").trim().slice(0, 120) || mail;
      await withTenant(s.tenantId, async () => {
        await db.update(SH).set({ status: b.accept ? "accepted" : "declined", respondedAt: new Date(), name }).where(eq(SH.id, s.id));
        const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, s.projectId));
        const { notify } = await import("./notify");
        await notify([s.invitedBy, p?.ownerId], { kind: "issue", title: `${name} (Taskboard) ${b.accept ? "accepted" : "declined"} the issues for ${p?.name ?? "a project"}`, link: `/issues?p=p:${s.projectId}` });
      });
      return { ok: true };
    }
    case "board": case "issue": {
      const mail = email(b.email);
      const s = await tbShare(mail, b.shareId);
      const a: issues.Access = { tenantId: s.tenantId, projectId: s.projectId, who: { ref: `s:${s.id}`, name: s.name || mail }, side: "shared", shareId: s.id };
      return withTenant(s.tenantId, async () => {
        if (op === "board") return issues.board(a, String(b.show ?? "open"));
        return runIssue(a, String(b.action ?? ""), b.id ? String(b.id) : null, (b.data ?? {}) as Record<string, unknown>);
      });
    }
    case "notify": {
      const u = await issues.zentraUserByEmail(email(b.email));
      if (!u) return { ok: false };
      const link = String(b.link ?? "");
      await issues.notifyUser(u.id, { kind: "issue", title: String(b.title ?? "Taskboard").slice(0, 200), body: b.body ? String(b.body) : null, link: link.startsWith("/issues") ? link : "/issues" });
      return { ok: true };
    }
    default: throw new HttpError(404, "unknown op");
  }
}

/** The one place issue actions are dispatched, for every kind of caller. */
export async function runIssue(a: issues.Access, action: string, id: string | null, data: Record<string, unknown>) {
  switch (action) {
    case "add": return { issue: await issues.addIssue(a, data) };
    case "update": if (!id) break; return { issue: await issues.updateIssue(a, id, data) };
    case "delete": if (!id) break; await issues.deleteIssue(a, id); return { ok: true };
    case "comment": if (!id) break; await issues.comment(a, id, data.body); return { ok: true };
    case "events": if (!id) break; return { events: await issues.events(a, id) };
  }
  throw new HttpError(400, "Unknown action.");
}

// ------------------------------------------------------------------ sharing a project (team side)
/**
 * Shares a project's issues with one person by email: a Zentra sign-in (any company) first, otherwise a
 * Taskboard user. They get a request to accept.
 */
export async function createShare(a: issues.Access, who: { id: string | null; name: string; email: string | null }, rawEmail: unknown) {
  const mail = String(rawEmail ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new HttpError(400, "Enter a valid email address.");
  if (who.email && mail === who.email.toLowerCase()) throw new HttpError(400, "That's your own email.");
  const [p] = await db.select().from(schema.projects).where(eq(schema.projects.id, a.projectId));
  if (!p) throw new HttpError(404, "Project not found");
  const live = await db.select().from(SH).where(and(eq(SH.projectId, p.id), sql`lower(${SH.email}) = ${mail}`, inArray(SH.status, ["pending", "accepted"])));
  if (live.length) throw new HttpError(400, live[0].status === "pending" ? "They already have a request for this project." : "This project is already shared with them.");

  const z = await issues.zentraUserByEmail(mail);
  let app: "zentra" | "taskboard" = "zentra", name: string | null = z?.name ?? null;
  if (!z) {
    if (!bridgeOn()) throw new HttpError(400, "No one signs in to Zentra with that email.");
    const t = await tb.whois(mail).catch(() => ({ exists: false, name: undefined }));
    if (!t.exists) throw new HttpError(400, "No one signs in to Zentra or Taskboard with that email.");
    app = "taskboard"; name = t.name ?? null;
  }
  const [s] = await db.insert(SH).values({ projectId: p.id, email: mail, app, userId: z?.id ?? null, name, invitedBy: who.id, invitedByName: who.name }).returning();
  const title = `${who.name} shared the issues for “${p.name}” with you`;
  if (app === "zentra") await issues.notifyUser(z!.id, { kind: "issue", title, body: "Accept to see the project on your Issues page.", link: "/issues?requests=1" });
  else await tb.notify(mail, title, "Accept to see the project on your Issues page.", `zentra:${s.id}`).catch(() => {});
  return s;
}
