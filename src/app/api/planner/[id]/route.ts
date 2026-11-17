import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { addItem, getPlan, setDay } from "@/lib/planner";

type Ctx = { params: Promise<{ id: string }> };
export const GET = tenantApi<Ctx>(async (req, _me, { params }) => {
  const sp = req.nextUrl.searchParams;
  return NextResponse.json(await getPlan((await params).id, sp.get("from") ?? "", sp.get("to") ?? ""));
});
/** Add an item to the plan. */
export const POST = tenantApi<Ctx>(async (req, me, { params }) => NextResponse.json(await addItem(me, (await params).id, await req.json())));
/** A day's note, reminder or approvals: { day, note?, remindAt?, manager?, client? }. */
export const PUT = tenantApi<Ctx>(async (req, me, { params }) => {
  const b = await req.json();
  return NextResponse.json(await setDay(me, (await params).id, String(b.day ?? ""), b));
});
