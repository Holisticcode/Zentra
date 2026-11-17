import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { deleteItem, updateItem } from "@/lib/planner";

type Ctx = { params: Promise<{ itemId: string }> };
export const PATCH = tenantApi<Ctx>(async (req, me, { params }) => NextResponse.json(await updateItem(me, (await params).itemId, await req.json())));
export const DELETE = tenantApi<Ctx>(async (_req, me, { params }) => { await deleteItem(me, (await params).itemId); return NextResponse.json({ ok: true }); });
