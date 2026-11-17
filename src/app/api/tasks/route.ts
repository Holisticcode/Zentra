import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { createTask, listTasks } from "@/lib/tasks";

export const GET = tenantApi(async (req, me) => NextResponse.json(await listTasks(me, Object.fromEntries(req.nextUrl.searchParams))));
export const POST = tenantApi(async (req, me) => NextResponse.json(await createTask(me, await req.json())));
