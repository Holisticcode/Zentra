import { NextResponse } from "next/server";
import { asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { can, inCompany, userApi } from "@/lib/auth";
import { incomingShares } from "@/lib/issues";
import { emailVouched } from "@/lib/identity";
import { bridgeOn, tb, type SharedRow } from "@/lib/bridge";

// Everything for the Issues page's project menu: this company's projects, projects shared with you from
// other companies, and (when linked) from Taskboard — plus requests waiting for you to accept.
export const GET = userApi(async (_req, me) => {
  const P = schema.projects;
  const own = can(me, "issues", 1) ? await inCompany(me, () => db.select({
    id: P.id, code: P.code, name: P.name, status: P.status, archived: P.archived,
    open: sql<number>`(select count(*)::int from zentra_issues i left join zentra_issue_statuses s on s.id = i.status_id where i.project_id = zentra_projects.id and not coalesce(s.done, false))`,
  }).from(P).where(eq(P.archived, false)).orderBy(asc(P.name))) : [];
  const local = me.userId ? await incomingShares(me.userId) : [];
  let remote: SharedRow[] = [], remoteError: string | null = null;
  if (bridgeOn() && me.email && me.userId && (await emailVouched(me.userId))) {
    try { remote = (await tb.sharedWith(me.email)).shares; } catch (e) { remoteError = (e as Error).message; }
  }
  return NextResponse.json({
    own, canIssues: can(me, "issues", 1),
    shared: [...local.map((s) => ({ ...s, key: `s:${s.id}`, app: "Zentra" })), ...remote.map((s) => ({ ...s, key: `r:${s.id}`, app: "Taskboard" }))],
    remoteError,
  });
});
