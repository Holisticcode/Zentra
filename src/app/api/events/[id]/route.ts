import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { deleteEvent, saveEvent } from "@/lib/calendar";

type Ctx = { params: Promise<{ id: string }> };
export const PATCH = tenantApi<Ctx>(async (req, me, { params }) => NextResponse.json(await saveEvent(me, await req.json(), (await params).id)));
export const DELETE = tenantApi<Ctx>(async (_req, me, { params }) => { await deleteEvent(me, (await params).id); return NextResponse.json({ ok: true }); });
