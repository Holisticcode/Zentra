import { NextResponse } from "next/server";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, can, tenantApi, type Me } from "@/lib/auth";
import { nextProjectCode } from "@/lib/issues";

const P = schema.projects, PM = schema.projectMembers, M = schema.teamMembers;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUS = ["live", "paused", "done"], PRIORITY = ["critical", "high", "normal", "low"];
const manageAll = (me: Me) => can(me, "projects", 2) || can(me, "tasks", 2);

/** Every project, with its people and how many open tasks and issues it has. */
export const GET = tenantApi(async () => {
  const rows = await db.select({
    p: P,
    openTasks: sql<number>`(select count(*)::int from zentra_tasks t where t.project_id = zentra_projects.id and t.status not in ('done','closed'))`,
    openIssues: sql<number>`(select count(*)::int from zentra_issues i left join zentra_issue_statuses s on s.id = i.status_id where i.project_id = zentra_projects.id and not coalesce(s.done, false))`,
    issues: sql<number>`(select count(*)::int from zentra_issues i where i.project_id = zentra_projects.id)`,
  }).from(P).orderBy(asc(P.name));
  const members = rows.length ? await db.select().from(PM).where(inArray(PM.projectId, rows.map((r) => r.p.id))) : [];
  return NextResponse.json(rows.map((r) => ({ ...r.p, openTasks: r.openTasks, openIssues: r.openIssues, issues: r.issues, memberIds: members.filter((m) => m.projectId === r.p.id).map((m) => m.memberId) })));
});

export const POST = tenantApi(async (req, me) => {
  const b = await req.json();
  const cur = b.id ? (await db.select().from(P).where(eq(P.id, String(b.id))))[0] : null;
  if (b.id && !cur) throw new HttpError(404, "Project not found");
  if (cur ? !(manageAll(me) || (me.id && cur.ownerId === me.id)) : !(can(me, "projects", 1) || can(me, "tasks", 2)))
    throw new HttpError(403, cur ? "Only the project's owner or a manager can change it." : "Your role can't create projects.");

  const has = (k: string) => k in b;
  const str = (k: string, n = 200) => String(b[k] ?? "").trim().slice(0, n) || null;
  const day = (k: string) => { const v = str(k, 10); if (v && !DAY.test(v)) throw new HttpError(400, "Dates must be YYYY-MM-DD."); return v; };
  const d: Partial<typeof P.$inferInsert> = {};
  if (has("name") || !cur) { const n = str("name", 120); if (!n) throw new HttpError(400, "Name the project."); d.name = n; }
  if (has("code")) d.code = str("code", 20);
  if (has("clientName")) d.clientName = str("clientName", 120);
  if (has("description")) d.description = str("description", 4000);
  if (has("startDate")) d.startDate = day("startDate");
  if (has("endDate")) d.endDate = day("endDate");
  if (has("status")) d.status = STATUS.includes(String(b.status)) ? String(b.status) : "live";
  if (has("priority")) d.priority = PRIORITY.includes(String(b.priority)) ? String(b.priority) : "normal";
  if (has("color") && /^#[0-9a-f]{6}$/i.test(String(b.color))) d.color = String(b.color);
  if (has("archived")) d.archived = !!b.archived;
  if (has("ownerId")) {
    const o = str("ownerId", 60);
    if (o && !(await db.select({ id: M.id }).from(M).where(eq(M.id, o))).length) throw new HttpError(400, "Pick the owner from your team.");
    d.ownerId = o;
  }
  const start = d.startDate ?? cur?.startDate, end = d.endDate ?? cur?.endDate;
  if (start && end && start > end) throw new HttpError(400, "The end date is before the start date.");

  let id = cur?.id;
  if (cur) { if (Object.keys(d).length) await db.update(P).set(d).where(eq(P.id, cur.id)); }
  else [{ id }] = await db.insert(P).values({ ...d, name: d.name!, code: d.code ?? (await nextProjectCode()), ownerId: has("ownerId") ? d.ownerId : me.id }).returning({ id: P.id });

  if (Array.isArray(b.memberIds)) {
    const ids = [...new Set((b.memberIds as unknown[]).map(String))];
    if (ids.length && (await db.select({ id: M.id }).from(M).where(inArray(M.id, ids))).length !== ids.length) throw new HttpError(400, "Pick people from your team.");
    await db.delete(PM).where(eq(PM.projectId, id!));
    if (ids.length) await db.insert(PM).values(ids.map((memberId) => ({ projectId: id!, memberId })));
  }
  const [p] = await db.select().from(P).where(eq(P.id, id!));
  return NextResponse.json(p);
});

/** Deletes a project with its issues and plan; its tasks stay, without a project. */
export const DELETE = tenantApi(async (req, me) => {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const [cur] = await db.select().from(P).where(eq(P.id, id));
  if (!cur) return NextResponse.json({ ok: true });
  if (!(manageAll(me) || (me.id && cur.ownerId === me.id))) throw new HttpError(403, "Only the project's owner or a manager can delete it.");
  await db.update(schema.tasks).set({ projectId: null }).where(eq(schema.tasks.projectId, id));
  await db.delete(P).where(eq(P.id, id));
  return NextResponse.json({ ok: true });
});
