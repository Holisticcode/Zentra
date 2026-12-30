// Issues on a project. The company's team raises and works on them; a project's issues can be shared with
// one person at a time (a Zentra sign-in in any company, or a Taskboard user), who accepts first and then
// works on them too. Statuses are per company and editable; "owner only" statuses (Completed, Sign off)
// can be set only by the project's owner or whoever raised the issue, never by someone it's shared with.
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { asPlatform, db, schema, withTenant } from "@/db";
import { can, type Me } from "./auth";
import { HttpError } from "./errors";
import { emailVouched } from "./identity";
import { notify } from "./notify";

const P = schema.projects, I = schema.issues, S = schema.issueStatuses, E = schema.issueEvents, SH = schema.issueShares, M = schema.teamMembers;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const txt = (v: unknown, n = 4000) => String(v ?? "").trim().slice(0, n);

export const DEFAULT_STATUSES = [
  { name: "Not started", color: "#94A3B8" }, { name: "Started", color: "#0EA5E9" }, { name: "In progress", color: "#6366F1" },
  { name: "Under testing", color: "#F59E0B" }, { name: "Under UAT", color: "#D946EF" }, { name: "Resolved", color: "#14B8A6" },
  { name: "Completed", color: "#16A34A", done: true, ownerOnly: true }, { name: "Sign off", color: "#334155", done: true, ownerOnly: true },
];

/** Who is acting, and from which side. Built by the routes (team member, Zentra sharee, or Taskboard sharee). */
export type Access = {
  tenantId: number; projectId: string;
  who: { ref: string; name: string };          // m:<member id> or s:<share id>
  side: "team" | "shared";
  me?: Me;                                      // the team member, on the team side
  shareId?: string;
};

// ------------------------------------------------------------------ statuses (run inside the company)
export async function statuses() {
  let rows = await db.select().from(S).orderBy(asc(S.sort), asc(S.name));
  if (!rows.length) {
    rows = await db.insert(S).values(DEFAULT_STATUSES.map((s, i) => ({ name: s.name, color: s.color, done: !!s.done, ownerOnly: !!s.ownerOnly, sort: i }))).returning();
    rows.sort((a, b) => a.sort - b.sort);
  }
  return rows;
}

/** Replaces the company's status list. Issues on a removed status move to the first one. */
export async function saveStatuses(list: unknown) {
  if (!Array.isArray(list) || !list.length) throw new HttpError(400, "Keep at least one status.");
  if (list.length > 20) throw new HttpError(400, "Up to 20 statuses.");
  const clean = list.map((x: Record<string, unknown>, i) => {
    const name = txt(x.name, 40);
    if (!name) throw new HttpError(400, "Every status needs a name.");
    return { id: typeof x.id === "string" && x.id ? x.id : null, name, color: /^#[0-9a-f]{6}$/i.test(String(x.color)) ? String(x.color) : "#64748B", done: !!x.done, ownerOnly: !!x.ownerOnly, sort: i };
  });
  if (new Set(clean.map((c) => c.name.toLowerCase())).size !== clean.length) throw new HttpError(400, "Two statuses have the same name.");
  if (!clean.some((c) => !c.done)) throw new HttpError(400, "Keep at least one open status (not counted as completed).");
  const cur = await statuses();
  const keep = new Set(clean.filter((c) => c.id).map((c) => c.id!));
  const saved: string[] = [];
  for (const c of clean) {
    if (c.id && cur.some((x) => x.id === c.id)) { await db.update(S).set({ name: c.name, color: c.color, done: c.done, ownerOnly: c.ownerOnly, sort: c.sort }).where(eq(S.id, c.id)); saved.push(c.id); }
    else { const [n] = await db.insert(S).values({ name: c.name, color: c.color, done: c.done, ownerOnly: c.ownerOnly, sort: c.sort }).returning({ id: S.id }); saved.push(n.id); }
  }
  const gone = cur.filter((x) => !keep.has(x.id)).map((x) => x.id);
  if (gone.length) {
    const first = (await statuses()).find((s) => !s.done && !gone.includes(s.id))!;
    await db.update(I).set({ statusId: first.id }).where(inArray(I.statusId, gone));
    await db.delete(S).where(inArray(S.id, gone));
  }
  return statuses();
}

// ------------------------------------------------------------------ projects (run inside the company)
export async function nextProjectCode() {
  const [r] = await db.select({ n: sql<number>`coalesce(max(nullif(regexp_replace(${P.code}, '\\D', '', 'g'), '')::int), 0)` }).from(P);
  return `PRJ-${String((r?.n ?? 0) + 1).padStart(3, "0")}`;
}

async function project(id: string) {
  const [p] = await db.select().from(P).where(eq(P.id, id));
  if (!p) throw new HttpError(404, "Project not found");
  return p;
}

/** Project owner: its owner, or a company owner. Raised-by: whoever raised the issue. */
const isProjectOwner = (a: Access, p: typeof P.$inferSelect) => a.side === "team" && (a.me?.role === "owner" || (!!a.me?.id && p.ownerId === a.me.id));

// ------------------------------------------------------------------ the board
export type IssueRow = {
  id: string; n: number; title: string; ownerRemarks: string | null; teamRemarks: string | null; dueDate: string | null;
  statusId: string | null; assignee: string | null; assigneeName: string | null; raisedBy: string | null; raisedByName: string;
  completedAt: string | null; createdAt: string; updatedAt: string; events: number;
  /** What the viewer may do with this issue. */
  can: { edit: string[]; final: boolean; delete: boolean };
};

async function people() {
  const team = await db.select({ id: M.id, name: M.name, canLogin: M.canLogin }).from(M).orderBy(M.name);
  const shared = await db.select({ id: SH.id, name: SH.name, email: SH.email, app: SH.app, projectId: SH.projectId }).from(SH).where(eq(SH.status, "accepted"));
  return { team, shared };
}

export async function board(a: Access, show: string = "open") {
  const p = await project(a.projectId);
  const sts = await statuses();
  const doneIds = new Set(sts.filter((s) => s.done).map((s) => s.id));
  const owner = isProjectOwner(a, p);
  const all = await db.select({ i: I, events: sql<number>`(select count(*)::int from zentra_issue_events e where e.issue_id = zentra_issues.id)` })
    .from(I).where(eq(I.projectId, p.id)).orderBy(asc(I.n));
  const { team, shared } = await people();
  const onProject = shared.filter((s) => s.projectId === p.id);
  const nameOf = (ref: string | null) => {
    if (!ref) return null;
    const [k, id] = [ref.slice(0, 1), ref.slice(2)];
    if (k === "m") return team.find((m) => m.id === id)?.name ?? "Former employee";
    const s = onProject.find((x) => x.id === id);
    return s ? (s.name || s.email) : "Former collaborator";
  };
  const canManage = a.side === "team" && !!a.me && can(a.me, "issues", 2);
  const today = new Date().toLocaleDateString("en-CA");
  const rows: IssueRow[] = all.map(({ i, events }) => {
    const mine = i.raisedBy === a.who.ref;
    const edit = a.side === "team" ? ["title", "ownerRemarks", "teamRemarks", "dueDate", "statusId", "assignee"] : mine ? ["title", "teamRemarks", "statusId"] : ["teamRemarks", "statusId"];
    return {
      id: i.id, n: i.n, title: i.title, ownerRemarks: i.ownerRemarks, teamRemarks: i.teamRemarks, dueDate: i.dueDate,
      statusId: i.statusId, assignee: i.assignee, assigneeName: nameOf(i.assignee), raisedBy: i.raisedBy, raisedByName: i.raisedByName,
      completedAt: i.completedAt?.toISOString() ?? null, createdAt: i.createdAt.toISOString(), updatedAt: i.updatedAt.toISOString(), events,
      can: { edit, final: a.side === "team" && (owner || mine), delete: a.side === "team" && (owner || canManage || mine) },
    };
  });
  const isDone = (r: IssueRow) => !!r.statusId && doneIds.has(r.statusId);
  const counts = Object.fromEntries(sts.map((s) => [s.id, rows.filter((r) => r.statusId === s.id).length]));
  const overdue = rows.filter((r) => !isDone(r) && r.dueDate && r.dueDate < today).length;
  const list = show === "all" ? rows : show === "completed" ? rows.filter(isDone) : rows.filter((r) => !isDone(r));
  if (a.side === "shared" && a.shareId) await db.update(SH).set({ lastSeenAt: new Date() }).where(eq(SH.id, a.shareId));
  return {
    project: {
      id: p.id, code: p.code, name: p.name, clientName: p.clientName, startDate: p.startDate, endDate: p.endDate, status: p.status,
      ownerName: team.find((m) => m.id === p.ownerId)?.name ?? null,
    },
    statuses: sts.map((s) => ({ id: s.id, name: s.name, color: s.color, done: s.done, ownerOnly: s.ownerOnly })),
    issues: list, counts, overdue, total: rows.length,
    people: [
      ...(a.side === "team" ? team.filter((m) => m.canLogin).map((m) => ({ ref: `m:${m.id}`, name: m.name })) : []),
      ...onProject.map((s) => ({ ref: `s:${s.id}`, name: s.name || s.email })),
    ],
    side: a.side, me: a.who.ref,
    can: { add: true, share: a.side === "team" && (owner || canManage), statuses: canManage, final: owner },
  };
}

// ------------------------------------------------------------------ changes
async function issue(a: Access, id: string) {
  const [i] = await db.select().from(I).where(and(eq(I.id, id), eq(I.projectId, a.projectId)));
  if (!i) throw new HttpError(404, "Issue not found");
  return i;
}
const log = (a: Access, issueId: string, body: string, kind = "change") =>
  db.insert(E).values({ issueId, byName: a.who.name, byRef: a.who.ref, kind, body: body.slice(0, 4000) });

async function checkStatus(a: Access, statusId: string, raisedBy: string | null) {
  const s = (await statuses()).find((x) => x.id === statusId);
  if (!s) throw new HttpError(400, "Pick a status from the list.");
  if (s.ownerOnly) {
    const p = await project(a.projectId);
    if (!(isProjectOwner(a, p) || (a.side === "team" && raisedBy === a.who.ref)))
      throw new HttpError(403, a.side === "shared" ? `Only the project's owner can mark an issue “${s.name}”. Set it to Resolved and they'll confirm.` : `Only the project's owner or whoever raised the issue can mark it “${s.name}”.`);
  }
  return s;
}
async function checkAssignee(a: Access, ref: string | null) {
  if (!ref) return null;
  if (a.side !== "team") throw new HttpError(403, "Only the project's team can assign issues.");
  const ok = ref.startsWith("m:") ? (await db.select({ id: M.id }).from(M).where(eq(M.id, ref.slice(2)))).length
    : ref.startsWith("s:") ? (await db.select({ id: SH.id }).from(SH).where(and(eq(SH.id, ref.slice(2)), eq(SH.projectId, a.projectId), eq(SH.status, "accepted")))).length : 0;
  if (!ok) throw new HttpError(400, "Pick someone from the list.");
  return ref;
}

export async function addIssue(a: Access, b: Record<string, unknown>) {
  await project(a.projectId);
  const title = txt(b.title);
  if (!title) throw new HttpError(400, "Describe the issue.");
  const due = txt(b.dueDate, 10) || null;
  if (due && !DAY.test(due)) throw new HttpError(400, "Pick a valid end date.");
  const sts = await statuses();
  const statusId = b.statusId ? (await checkStatus(a, String(b.statusId), a.who.ref)).id : sts.find((s) => !s.done)!.id;
  const assignee = await checkAssignee(a, b.assignee ? String(b.assignee) : null);
  const [{ n }] = await db.select({ n: sql<number>`coalesce(max(${I.n}), 0) + 1` }).from(I).where(eq(I.projectId, a.projectId));
  const [i] = await db.insert(I).values({
    projectId: a.projectId, n, title, dueDate: due, statusId, assignee,
    ownerRemarks: a.side === "team" ? txt(b.ownerRemarks) || null : null, teamRemarks: txt(b.teamRemarks) || null,
    raisedBy: a.who.ref, raisedByName: a.who.name,
  }).returning();
  await log(a, i.id, "Raised the issue");
  await tell(a, i, `${a.who.name} raised issue #${i.n}`, title);
  return i;
}

export async function updateIssue(a: Access, id: string, b: Record<string, unknown>) {
  const i = await issue(a, id);
  const allowed = a.side === "team" ? ["title", "ownerRemarks", "teamRemarks", "dueDate", "statusId", "assignee"] : i.raisedBy === a.who.ref ? ["title", "teamRemarks", "statusId"] : ["teamRemarks", "statusId"];
  const asked = Object.keys(b).filter((k) => ["title", "ownerRemarks", "teamRemarks", "dueDate", "statusId", "assignee"].includes(k));
  const denied = asked.filter((k) => !allowed.includes(k));
  if (denied.length) throw new HttpError(403, a.side === "shared" ? "You can change the status and your remarks on issues shared with you." : "You can't change that.");
  const d: Partial<typeof I.$inferInsert> = { updatedAt: new Date() };
  const changes: string[] = [];
  if ("title" in b) { const t = txt(b.title); if (!t) throw new HttpError(400, "Describe the issue."); if (t !== i.title) { d.title = t; changes.push("Edited the issue"); } }
  if ("ownerRemarks" in b) { const v = txt(b.ownerRemarks) || null; if (v !== i.ownerRemarks) { d.ownerRemarks = v; changes.push(v ? `Owner remarks: ${v}` : "Cleared owner remarks"); } }
  if ("teamRemarks" in b) { const v = txt(b.teamRemarks) || null; if (v !== i.teamRemarks) { d.teamRemarks = v; changes.push(v ? `Team remarks: ${v}` : "Cleared team remarks"); } }
  if ("dueDate" in b) {
    const v = txt(b.dueDate, 10) || null;
    if (v && !DAY.test(v)) throw new HttpError(400, "Pick a valid end date.");
    if (v !== i.dueDate) { d.dueDate = v; changes.push(v ? `End date ${v}` : "Removed the end date"); }
  }
  let statusName: string | null = null, nowDone = false;
  if ("statusId" in b && b.statusId !== i.statusId) {
    const s = await checkStatus(a, String(b.statusId), i.raisedBy);
    const was = (await statuses()).find((x) => x.id === i.statusId);
    // Re-opening something the owner signed off is the owner's call too.
    if (was?.ownerOnly && !s.ownerOnly) await checkStatus(a, was.id, i.raisedBy);
    d.statusId = s.id; d.completedAt = s.done ? new Date() : null; statusName = s.name; nowDone = s.done;
    changes.push(`Status: ${s.name}`);
  }
  if ("assignee" in b) {
    const v = await checkAssignee(a, b.assignee ? String(b.assignee) : null);
    if (v !== i.assignee) { d.assignee = v; changes.push(v ? "Assigned" : "Unassigned"); }
  }
  if (!changes.length) return i;
  const [u] = await db.update(I).set(d).where(eq(I.id, i.id)).returning();
  for (const c of changes) await log(a, i.id, c);
  if (statusName) await tell(a, u, `#${u.n} is now ${statusName}${nowDone ? " ✓" : ""}`, u.title);
  else if ("assignee" in d && d.assignee) await tell(a, u, `${a.who.name} assigned issue #${u.n}`, u.title, [d.assignee]);
  return u;
}

export async function deleteIssue(a: Access, id: string) {
  const i = await issue(a, id);
  const p = await project(a.projectId);
  if (!(a.side === "team" && (isProjectOwner(a, p) || (a.me && can(a.me, "issues", 2)) || i.raisedBy === a.who.ref)))
    throw new HttpError(403, "Only the project's owner or whoever raised it can delete an issue.");
  await db.delete(I).where(eq(I.id, i.id));
}

export async function comment(a: Access, id: string, body: unknown) {
  const i = await issue(a, id);
  const t = txt(body);
  if (!t) throw new HttpError(400, "Write something first.");
  await log(a, i.id, t, "comment");
  await db.update(I).set({ updatedAt: new Date() }).where(eq(I.id, i.id));
  await tell(a, i, `${a.who.name} commented on #${i.n}`, t);
}

export async function events(a: Access, id: string) {
  const i = await issue(a, id);
  return db.select({ id: E.id, byName: E.byName, kind: E.kind, body: E.body, createdAt: E.createdAt }).from(E).where(eq(E.issueId, i.id)).orderBy(desc(E.createdAt)).limit(200);
}

// ------------------------------------------------------------------ telling people
/**
 * The project's owner and the assignee hear about changes from others. People it's shared with hear
 * about changes from the team (in Zentra: in every company they sign in to; in Taskboard: through the link).
 */
async function tell(a: Access, i: typeof I.$inferSelect, title: string, body: string, only?: string[]) {
  const p = await project(a.projectId);
  const refs = only ?? [p.ownerId ? `m:${p.ownerId}` : null, i.assignee, i.raisedBy].filter((x): x is string => !!x);
  const targets = [...new Set(refs)].filter((r) => r !== a.who.ref);
  const team = targets.filter((r) => r.startsWith("m:")).map((r) => r.slice(2));
  const link = `/issues?p=p:${p.id}&issue=${i.id}`;
  if (team.length) await notify(team, { kind: "issue", title: `${p.name}: ${title}`, body: body.slice(0, 200), link });
  const shareIds = targets.filter((r) => r.startsWith("s:")).map((r) => r.slice(2));
  // On the team's changes, everyone the project is shared with hears too.
  if (a.side === "team") for (const s of await db.select({ id: SH.id }).from(SH).where(and(eq(SH.projectId, p.id), eq(SH.status, "accepted")))) shareIds.push(s.id);
  if (shareIds.length) {
    const rows = await db.select().from(SH).where(and(inArray(SH.id, [...new Set(shareIds)]), eq(SH.status, "accepted")));
    for (const s of rows) {
      if (`s:${s.id}` === a.who.ref) continue;
      const note = { kind: "issue", title: `${p.name}: ${title}`, body: body.slice(0, 200), link: `/issues?p=s:${s.id}&issue=${i.id}` };
      if (s.app === "zentra" && s.userId) await notifyUser(s.userId, note);
      else if (s.app === "taskboard") await bridgeNotify(s, note);
    }
  }
}

/** A notification for a sign-in, in every company they can open (it's about something shared with them). */
export async function notifyUser(userId: string, n: { kind: string; title: string; body?: string | null; link?: string | null }) {
  await asPlatform(async () => {
    const ms = await db.select({ tenantId: M.tenantId, id: M.id }).from(M).where(and(eq(M.userId, userId), eq(M.canLogin, true)));
    if (ms.length) await db.insert(schema.notifications).values(ms.map((m) => ({
      tenantId: m.tenantId, memberId: m.id, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 500) ?? null, link: n.link ?? null,
    })));
  });
}

// Set by lib/bridge to avoid a circular import; tells Taskboard about a change for one of its users.
let bridgeNotify: (s: typeof SH.$inferSelect, n: { title: string; body?: string | null; link?: string | null }) => Promise<void> = async () => {};
export function setBridgeNotify(fn: typeof bridgeNotify) { bridgeNotify = fn; }

// ------------------------------------------------------------------ shares (team side, inside the company)
export async function listShares(projectId: string) {
  return db.select().from(SH).where(and(eq(SH.projectId, projectId), inArray(SH.status, ["pending", "accepted", "declined"]))).orderBy(desc(SH.createdAt));
}

/** Who a sign-in email belongs to in Zentra (any company). */
export async function zentraUserByEmail(email: string) {
  const [u] = await asPlatform(() => db.select({ id: schema.users.id, name: schema.users.name }).from(schema.users).where(sql`lower(${schema.users.email}) = ${email.toLowerCase()}`));
  return u && (await emailVouched(u.id)) ? u : null;
}

export async function revokeShare(a: Access, shareId: string) {
  const [s] = await db.select().from(SH).where(and(eq(SH.id, shareId), eq(SH.projectId, a.projectId)));
  if (!s) throw new HttpError(404, "Not found");
  await db.update(SH).set({ status: "revoked", respondedAt: new Date() }).where(eq(SH.id, s.id));
  await db.update(I).set({ assignee: null }).where(and(eq(I.projectId, a.projectId), eq(I.assignee, `s:${s.id}`)));
  return s;
}

// ------------------------------------------------------------------ the person a project is shared with
/** Shares waiting for, or accepted by, this sign-in (any company). Platform read, limited to their own rows. */
export async function incomingShares(userId: string) {
  return asPlatform(async () => {
    const rows = await db.select({ s: SH, project: P.name, code: P.code, company: schema.tenants.name })
      .from(SH).innerJoin(P, and(eq(P.id, SH.projectId), eq(P.tenantId, SH.tenantId))).innerJoin(schema.tenants, eq(schema.tenants.id, SH.tenantId))
      .where(and(eq(SH.userId, userId), eq(SH.app, "zentra"), inArray(SH.status, ["pending", "accepted"]))).orderBy(asc(P.name));
    return rows.map((r) => ({ id: r.s.id, status: r.s.status, project: r.project, code: r.code, company: r.company, invitedBy: r.s.invitedByName, at: r.s.createdAt.toISOString() }));
  });
}

/** Opens a share for its recipient: checks it's theirs and accepted. */
export async function shareAccess(userId: string, name: string, shareId: string): Promise<Access> {
  const [s] = await asPlatform(() => db.select().from(SH).where(and(eq(SH.id, shareId), eq(SH.userId, userId), eq(SH.app, "zentra"), eq(SH.status, "accepted"))));
  if (!s) throw new HttpError(404, "That project isn't shared with you (any more).");
  return { tenantId: s.tenantId, projectId: s.projectId, who: { ref: `s:${s.id}`, name: s.name || name }, side: "shared", shareId: s.id };
}

/** Accept or decline a share sent to this sign-in. */
export async function respond(userId: string, name: string, shareId: string, accept: boolean) {
  const [s] = await asPlatform(() => db.select().from(SH).where(and(eq(SH.id, shareId), eq(SH.userId, userId), eq(SH.status, "pending"))));
  if (!s) throw new HttpError(404, "That request was withdrawn or already answered.");
  await withTenant(s.tenantId, async () => {
    await db.update(SH).set({ status: accept ? "accepted" : "declined", respondedAt: new Date(), name }).where(eq(SH.id, s.id));
    const [p] = await db.select().from(P).where(eq(P.id, s.projectId));
    const to = [s.invitedBy, p?.ownerId].filter((x): x is string => !!x);
    await notify(to, { kind: "issue", title: `${name} ${accept ? "accepted" : "declined"} the issues for ${p?.name ?? "a project"}`, link: `/issues?p=p:${s.projectId}` });
  });
  return { tenantId: s.tenantId, projectId: s.projectId };
}

