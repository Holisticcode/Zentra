import { NextResponse } from "next/server";
import { and, desc, eq, gte, lt, sql, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { tenantApi } from "@/lib/auth";
import { recordCall } from "@/lib/calls";

const CL = schema.calls, C = schema.contacts, M = schema.teamMembers;

export const GET = tenantApi(async (req) => {
  const p = req.nextUrl.searchParams;
  const from = p.get("from") ? new Date(p.get("from")!) : new Date(Date.now() - 30 * 86400000);
  const to = p.get("to") ? new Date(p.get("to")!) : new Date(Date.now() + 86400000);
  const conds: (SQL | undefined)[] = [gte(CL.startedAt, from), lt(CL.startedAt, to)];
  if (p.get("member")) conds.push(eq(CL.memberId, p.get("member")!));
  if (p.get("contact")) conds.push(eq(CL.contactId, p.get("contact")!));
  if (p.get("direction")) conds.push(eq(CL.direction, p.get("direction")!));
  if (p.get("provider")) conds.push(eq(CL.provider, p.get("provider")!));
  const where = and(...conds);
  const [rows, [stats], perMember, perDay] = await Promise.all([
    db.select({ c: CL, contactName: C.fullName, memberName: M.name, memberColor: M.color }).from(CL)
      .leftJoin(C, eq(C.id, CL.contactId)).leftJoin(M, eq(M.id, CL.memberId)).where(where).orderBy(desc(CL.startedAt)).limit(300),
    db.select({
      total: sql<number>`count(*)::int`, connected: sql<number>`count(*) filter (where ${CL.durationSec} > 0)::int`,
      talk: sql<number>`coalesce(sum(${CL.durationSec}), 0)::int`, inbound: sql<number>`count(*) filter (where ${CL.direction} = 'inbound')::int`,
      leads: sql<number>`count(distinct ${CL.contactId})::int`,
    }).from(CL).where(where),
    db.select({ memberId: CL.memberId, name: M.name, color: M.color, n: sql<number>`count(*)::int`, talk: sql<number>`coalesce(sum(${CL.durationSec}),0)::int` })
      .from(CL).leftJoin(M, eq(M.id, CL.memberId)).where(where).groupBy(CL.memberId, M.name, M.color).orderBy(sql`count(*) desc`),
    db.select({ day: sql<string>`to_char(${CL.startedAt}, 'YYYY-MM-DD')`, n: sql<number>`count(*)::int` }).from(CL).where(where).groupBy(sql`1`).orderBy(sql`1`),
  ]);
  return NextResponse.json({ rows, stats, perMember, perDay });
});

export const POST = tenantApi(async (req, me) => {
  const b = await req.json();
  return NextResponse.json(await recordCall({ ...b, memberId: b.memberId || me.id, provider: "manual-entry" }, me.name));
});
