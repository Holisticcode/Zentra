import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { createTodo, listTodos } from "@/lib/todos";

export const GET = tenantApi(async (req, me) => NextResponse.json(await listTodos(me, req.nextUrl.searchParams.get("who") ?? "me")));
export const POST = tenantApi(async (req, me) => NextResponse.json(await createTodo(me, await req.json())));
