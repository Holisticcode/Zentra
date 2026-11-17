import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { and, desc, eq, gte, ilike, inArray, notInArray, or, type SQL } from "drizzle-orm";
import { db, schema } from "@/db";
import { CLOSED_STAGES } from "@/lib/constants";

export const dynamic = "force-dynamic";
const C = schema.contacts;

/** Open leads plus anything closed in the last 30 days. */
export const GET = tenantApi(async (req) => {
  const p = req.nextUrl.searchParams;
  const filters: (SQL | undefined)[] = [];
  if (p.get("owner")) filters.push(eq(C.ownerId, p.get("owner")!));
  if (p.get("source")) filters.push(inArray(C.source, p.get("source")!.split(",")));
  const q = p.get("q")?.trim();
  if (q) filters.push(or(ilike(C.fullName, `%${q}%`), ilike(C.phone, `%${q}%`), ilike(C.email, `%${q}%`)));

  const recent = new Date(Date.now() - 30 * 86400000);
  const items = await db.query.contacts.findMany({
    where: and(...filters, or(notInArray(C.stage, CLOSED_STAGES), gte(C.stageUpdatedAt, recent))),
    orderBy: desc(C.createdAt),
    limit: 1000,
    columns: {
      id: true, fullName: true, phone: true, stage: true, nextFollowUp: true, callAttempts: true,
      source: true, course: true, outcomeReason: true, createdAt: true, stageUpdatedAt: true,
    },
    with: { owner: { columns: { name: true, color: true } } },
  });
  return NextResponse.json(items);
});
