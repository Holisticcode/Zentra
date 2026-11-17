import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { calendarItems, saveEvent } from "@/lib/calendar";

export const GET = tenantApi(async (req, me) => {
  const p = req.nextUrl.searchParams;
  const from = new Date(p.get("from") ?? ""), to = new Date(p.get("to") ?? "");
  if (isNaN(from.getTime()) || isNaN(to.getTime()) || to.getTime() - from.getTime() > 100 * 86400000) throw new HttpError(400, "Pass a from/to range of up to 100 days.");
  return NextResponse.json(await calendarItems(me, from, to, p.get("who") || undefined));
});
export const POST = tenantApi(async (req, me) => NextResponse.json(await saveEvent(me, await req.json())));
