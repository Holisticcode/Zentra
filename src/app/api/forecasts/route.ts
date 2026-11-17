import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { forecastReport, monthKey } from "@/lib/analytics";

const TG = schema.targets;
export const GET = tenantApi(async (req) => NextResponse.json(await forecastReport(req.nextUrl.searchParams.get("period") || monthKey())));

/** Set (or clear, with value null) one forecast: { period, metric, scope, scopeId, value }. */
export const POST = tenantApi(async (req, me) => {
  const b = await req.json();
  if (!/^\d{4}-\d{2}$/.test(b.period ?? "")) throw new HttpError(400, "Pick a month.");
  if (!["leads", "enrolments", "revenue", "calls"].includes(b.metric)) throw new HttpError(400, "Unknown measure.");
  if (!["company", "department", "member"].includes(b.scope)) throw new HttpError(400, "Unknown scope.");
  const where = and(eq(TG.period, b.period), eq(TG.metric, b.metric), eq(TG.scope, b.scope), eq(TG.scopeId, b.scopeId ?? ""));
  if (b.value === null || b.value === "") { await db.delete(TG).where(where); return NextResponse.json({ ok: true }); }
  const value = Number(b.value);
  if (!Number.isFinite(value) || value < 0) throw new HttpError(400, "Enter a number of 0 or more.");
  const [existing] = await db.select({ id: TG.id }).from(TG).where(where);
  if (existing) await db.update(TG).set({ value: String(value), setBy: me.name }).where(eq(TG.id, existing.id));
  else await db.insert(TG).values({ period: b.period, metric: b.metric, scope: b.scope, scopeId: b.scopeId ?? "", value: String(value), setBy: me.name });
  return NextResponse.json({ ok: true });
}, { perm: ["forecasts", 2] });
