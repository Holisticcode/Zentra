import { NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { campaignBreakdown, monthKey } from "@/lib/analytics";

const S = schema.campaignSpend;
export const GET = tenantApi(async (req) => {
  const p = req.nextUrl.searchParams;
  return NextResponse.json(await campaignBreakdown(p.get("from") || monthKey(), p.get("to") || monthKey()));
});
/** Enter ad spend for a campaign and month: { campaign, period, amount } (amount null removes it). */
export const POST = tenantApi(async (req) => {
  const b = await req.json();
  const campaign = String(b.campaign ?? "").trim();
  if (!campaign || !/^\d{4}-\d{2}$/.test(b.period ?? "")) throw new HttpError(400, "Pick a campaign and month.");
  const where = and(sql`lower(${S.campaign}) = ${campaign.toLowerCase()}`, eq(S.period, b.period));
  if (b.amount === null || b.amount === "") { await db.delete(S).where(where); return NextResponse.json({ ok: true }); }
  const amount = Number(b.amount);
  if (!Number.isFinite(amount) || amount < 0) throw new HttpError(400, "Enter the amount spent.");
  const [ex] = await db.select({ id: S.id }).from(S).where(where);
  if (ex) await db.update(S).set({ amount: amount.toFixed(2) }).where(eq(S.id, ex.id));
  else await db.insert(S).values({ campaign, period: b.period, amount: amount.toFixed(2) });
  return NextResponse.json({ ok: true });
}, { perm: ["campaigns", 2] });
