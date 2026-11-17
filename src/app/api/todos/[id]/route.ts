import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { deleteTodo, updateTodo } from "@/lib/todos";

type Ctx = { params: Promise<{ id: string }> };
/** PATCH ?source=task updates a task row (status, or a remark added as a note). */
export const PATCH = tenantApi<Ctx>(async (req, me, { params }) =>
  NextResponse.json(await updateTodo(me, (await params).id, await req.json(), req.nextUrl.searchParams.get("source") === "task" ? "task" : "todo")));
export const DELETE = tenantApi<Ctx>(async (_req, me, { params }) => { await deleteTodo(me, (await params).id); return NextResponse.json({ ok: true }); });
