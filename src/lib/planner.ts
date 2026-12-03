// Planner: a per-project content plan (posts, reels, stories, meetings, tasks, notes) by day, with
// manager and client approval per day, reminders, files, and share links for clients.
import crypto from "node:crypto";
import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { asSystem, db, schema, withTenant } from "@/db";
import { can, type Me } from "./auth";
import { nextProjectCode } from "./issues";
import { HttpError } from "./errors";
import { notify } from "./notify";
import { randomToken } from "./password";
import { licenceState } from "./licence";

const P = schema.projects, PM = schema.projectMembers, I = schema.planItems, PD = schema.planDays, S = schema.planShares, D = schema.documents, M = schema.teamMembers;
export const PLAN_KINDS = ["post", "reel", "story", "meeting", "task", "note"] as const;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const hash = (t: string) => crypto.createHash("sha256").update("zentra-plan:" + t).digest("hex");
const dayFolder = (projectId: string, day: string) => `plan:${projectId}:${day}`;

// ------------------------------------------------------------------ projects
export async function listPlanProjects(from: string, to: string) {
  const [projects, members, counts, shares] = await Promise.all([
    db.select().from(P).where(eq(P.archived, false)).orderBy(asc(P.name)),
    db.select().from(PM),
    db.select({ projectId: I.projectId, n: sql<number>`count(*)::int` }).from(I).where(and(gte(I.day, from), lte(I.day, to))).groupBy(I.projectId),
    db.select({ projectId: S.projectId, n: sql<number>`count(*)::int` }).from(S).where(isNull(S.revokedAt)).groupBy(S.projectId),
  ]);
  return projects.map((p) => ({
    ...p, memberIds: members.filter((m) => m.projectId === p.id).map((m) => m.memberId),
    plannedInRange: counts.find((c) => c.projectId === p.id)?.n ?? 0, shares: shares.find((c) => c.projectId === p.id)?.n ?? 0,
  }));
}

export async function saveProject(me: Me, b: Record<string, unknown>) {
  const name = String(b.name ?? "").trim();
  if (!name) throw new HttpError(400, "Name the project.");
  const data: Partial<typeof P.$inferInsert> = {
    name: name.slice(0, 120),
    status: ["live", "paused", "done"].includes(String(b.status)) ? String(b.status) : "live",
    priority: ["critical", "high", "normal", "low"].includes(String(b.priority)) ? String(b.priority) : "normal",
    clientName: String(b.clientName ?? "").trim().slice(0, 120) || null,
    ownerId: (b.ownerId as string) || null,
    color: typeof b.color === "string" && /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : undefined,
  };
  const ids = Array.isArray(b.memberIds) ? [...new Set(b.memberIds.map(String))] : null;
  const check = [...(ids ?? []), ...(data.ownerId ? [data.ownerId] : [])];
  if (check.length && (await db.select({ id: M.id }).from(M).where(inArray(M.id, check))).length !== new Set(check).size) throw new HttpError(400, "Pick people from your team.");
  let id = b.id ? String(b.id) : null;
  if (id) {
    const [cur] = await db.select().from(P).where(eq(P.id, id));
    if (!cur) throw new HttpError(404, "Project not found");
    await db.update(P).set(data).where(eq(P.id, id));
  } else {
    [{ id }] = await db.insert(P).values({ ...data, code: await nextProjectCode(), ownerId: data.ownerId ?? me.id } as typeof P.$inferInsert).returning({ id: P.id });
  }
  if (ids) {
    await db.delete(PM).where(eq(PM.projectId, id!));
    if (ids.length) await db.insert(PM).values(ids.map((memberId) => ({ projectId: id!, memberId })));
  }
  return { id };
}

// ------------------------------------------------------------------ the plan
async function project(id: string) {
  const [p] = await db.select().from(P).where(eq(P.id, id));
  if (!p) throw new HttpError(404, "Project not found");
  return p;
}

/** Items, day rows (approvals, notes, reminders) and day files for a project between two dates. */
export async function getPlan(projectId: string, from: string, to: string) {
  if (!ISO.test(from) || !ISO.test(to)) throw new HttpError(400, "Dates must be YYYY-MM-DD.");
  const p = await project(projectId);
  const [items, days, files, members] = await Promise.all([
    db.select().from(I).where(and(eq(I.projectId, projectId), gte(I.day, from), lte(I.day, to))).orderBy(asc(I.day), sql`${I.atTime} asc nulls last`, asc(I.sort), asc(I.createdAt)),
    db.select().from(PD).where(and(eq(PD.projectId, projectId), gte(PD.day, from), lte(PD.day, to))),
    db.select({ id: D.id, name: D.name, size: D.size, mime: D.mime, folder: D.folder, uploadedBy: D.uploadedBy, createdAt: D.createdAt }).from(D)
      .where(and(sql`${D.folder} like ${`plan:${projectId}:%`}`, sql`right(${D.folder}, 10) between ${from} and ${to}`)),
    db.select({ memberId: PM.memberId }).from(PM).where(eq(PM.projectId, projectId)),
  ]);
  return {
    project: { ...p, memberIds: members.map((m) => m.memberId) },
    items, days, files: files.map((f) => ({ ...f, day: f.folder!.slice(`plan:${projectId}:`.length) })),
  };
}

function itemData(b: Record<string, unknown>) {
  const d: Partial<typeof I.$inferInsert> = {};
  if ("title" in b) { const t = String(b.title ?? "").trim(); if (!t) throw new HttpError(400, "Give it a title."); d.title = t.slice(0, 300); }
  if ("kind" in b) { if (!PLAN_KINDS.includes(b.kind as never)) throw new HttpError(400, "Pick a type."); d.kind = String(b.kind); }
  if ("day" in b) { if (!ISO.test(String(b.day))) throw new HttpError(400, "Pick a date."); d.day = String(b.day); }
  if ("notes" in b) d.notes = String(b.notes ?? "").trim().slice(0, 4000) || null;
  if ("atTime" in b) { const v = String(b.atTime ?? ""); if (v && !/^\d{2}:\d{2}$/.test(v)) throw new HttpError(400, "Time must be HH:MM."); d.atTime = v || null; }
  if ("done" in b) d.done = !!b.done;
  if ("remindAt" in b) { const v = b.remindAt ? new Date(String(b.remindAt)) : null; if (v && isNaN(v.getTime())) throw new HttpError(400, "That reminder time isn't valid."); d.remindAt = v; d.remindedAt = null; }
  return d;
}

export async function addItem(me: Me, projectId: string, b: Record<string, unknown>) {
  await project(projectId);
  const [i] = await db.insert(I).values({ ...itemData({ kind: "post", ...b }), projectId, createdBy: me.id } as typeof I.$inferInsert).returning();
  return i;
}
export async function updateItem(_me: Me, id: string, b: Record<string, unknown>) {
  const [i] = await db.update(I).set(itemData(b)).where(eq(I.id, id)).returning();
  if (!i) throw new HttpError(404, "Not found");
  return i;
}
export async function deleteItem(_me: Me, id: string) { await db.delete(I).where(eq(I.id, id)); }

/** Day note, day reminder, and approvals. Manager approval: owners, the project owner, or "Plan & approve as manager". */
export async function setDay(me: Me, projectId: string, day: string, b: Record<string, unknown>) {
  if (!ISO.test(day)) throw new HttpError(400, "Pick a date.");
  const p = await project(projectId);
  const patch: Partial<typeof PD.$inferInsert> = {};
  if ("manager" in b) {
    if (!(can(me, "planner", 2) || p.ownerId === me.id)) throw new HttpError(403, "Only a manager or the project owner can approve as manager.");
    patch.managerBy = b.manager ? me.name : null; patch.managerAt = b.manager ? new Date() : null;
  }
  if ("client" in b) { patch.clientBy = b.client ? `${me.name} (for client)` : null; patch.clientAt = b.client ? new Date() : null; }
  if ("note" in b) patch.note = String(b.note ?? "").trim().slice(0, 4000) || null;
  if ("remindAt" in b) { const v = b.remindAt ? new Date(String(b.remindAt)) : null; if (v && isNaN(v.getTime())) throw new HttpError(400, "That reminder time isn't valid."); patch.remindAt = v; patch.remindedAt = null; }
  await db.insert(PD).values({ projectId, day, ...patch }).onConflictDoUpdate({ target: [PD.tenantId, PD.projectId, PD.day], set: patch });
  const [row] = await db.select().from(PD).where(and(eq(PD.projectId, projectId), eq(PD.day, day)));
  return row;
}
export const dayFolderOf = dayFolder;

// ------------------------------------------------------------------ client share links
export async function listShares(projectId: string) {
  return db.select({ id: S.id, name: S.name, email: S.email, canApprove: S.canApprove, createdAt: S.createdAt, lastViewedAt: S.lastViewedAt })
    .from(S).where(and(eq(S.projectId, projectId), isNull(S.revokedAt))).orderBy(asc(S.createdAt));
}
export async function createShare(me: Me, projectId: string, b: Record<string, unknown>) {
  await project(projectId);
  const name = String(b.name ?? "").trim();
  if (!name) throw new HttpError(400, "Who is this link for?");
  const token = randomToken(24);
  await db.insert(S).values({ projectId, tokenHash: hash(token), name: name.slice(0, 120), email: String(b.email ?? "").trim().slice(0, 200) || null, canApprove: b.canApprove !== false, createdBy: me.id });
  return { token };
}
export async function revokeShare(id: string) { await db.update(S).set({ revokedAt: new Date() }).where(eq(S.id, id)); }

/**
 * Opens a client link: finds which company and project it belongs to (outside any company),
 * then runs `fn` inside that company only. Returns null for unknown or revoked links.
 */
export type Share = { id: string; projectId: string; name: string; canApprove: boolean; publicId: string; companyName: string };
export async function withShare<T>(token: string, fn: (share: Share) => Promise<T>): Promise<T | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const [s] = await asSystem(() => db.select().from(S).where(and(eq(S.tokenHash, hash(token)), isNull(S.revokedAt))));
  if (!s) return null;
  const [t] = await asSystem(() => db.select().from(schema.tenants).where(eq(schema.tenants.id, s.tenantId)));
  if (!t || licenceState(t).blocked) return null;
  return withTenant(s.tenantId, async () => {
    await db.update(S).set({ lastViewedAt: new Date() }).where(eq(S.id, s.id));
    return fn({ id: s.id, projectId: s.projectId, name: s.name, canApprove: s.canApprove, publicId: t.publicId, companyName: t.name });
  });
}
export async function clientApprove(share: { projectId: string; name: string; canApprove: boolean }, day: string, approved: boolean) {
  if (!share.canApprove) throw new HttpError(403, "This link can view the plan but not approve it.");
  if (!ISO.test(day)) throw new HttpError(400, "Pick a date.");
  const patch = { clientBy: approved ? share.name : null, clientAt: approved ? new Date() : null };
  await db.insert(PD).values({ projectId: share.projectId, day, ...patch }).onConflictDoUpdate({ target: [PD.tenantId, PD.projectId, PD.day], set: patch });
  const p = await project(share.projectId);
  const members = await db.select({ id: PM.memberId }).from(PM).where(eq(PM.projectId, share.projectId));
  await notify([p.ownerId, ...members.map((m) => m.id)], {
    kind: "planner", title: `${share.name} ${approved ? "approved" : "un-approved"} ${p.name} for ${new Date(day + "T00:00:00").toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short" })}`,
    link: `/planner?project=${share.projectId}&date=${day}`,
  });
}

// ------------------------------------------------------------------ reminders (every minute)
export async function planReminders() {
  const now = new Date();
  const items = await db.select().from(I).where(and(isNull(I.remindedAt), lte(I.remindAt, now))).limit(300);
  const days = await db.select().from(PD).where(and(isNull(PD.remindedAt), lte(PD.remindAt, now))).limit(300);
  const ids = [...new Set([...items.map((i) => i.projectId), ...days.map((d) => d.projectId)])];
  if (!ids.length) return;
  const [projects, members] = await Promise.all([db.select().from(P).where(inArray(P.id, ids)), db.select().from(PM).where(inArray(PM.projectId, ids))]);
  const who = (pid: string, extra?: string | null) => [projects.find((p) => p.id === pid)?.ownerId, extra, ...members.filter((m) => m.projectId === pid).map((m) => m.memberId)];
  const pname = (pid: string) => projects.find((p) => p.id === pid)?.name ?? "Planner";
  for (const i of items) {
    await notify(who(i.projectId, i.createdBy), { kind: "planner", title: `Reminder: ${i.title}`, body: `${pname(i.projectId)} · ${i.day}${i.atTime ? ` ${i.atTime}` : ""}`, link: `/planner?project=${i.projectId}&date=${i.day}`, dedupeKey: `plan:${i.id}:${i.remindAt?.getTime()}` });
    await db.update(I).set({ remindedAt: now }).where(eq(I.id, i.id));
  }
  for (const d of days) {
    await notify(who(d.projectId), { kind: "planner", title: `Reminder: ${pname(d.projectId)} — ${d.day}`, body: d.note, link: `/planner?project=${d.projectId}&date=${d.day}`, dedupeKey: `planday:${d.projectId}:${d.day}:${d.remindAt?.getTime()}` });
    await db.update(PD).set({ remindedAt: now }).where(and(eq(PD.projectId, d.projectId), eq(PD.day, d.day)));
  }
}
