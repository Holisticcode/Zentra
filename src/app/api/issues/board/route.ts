import { NextResponse } from "next/server";
import { userApi } from "@/lib/auth";
import { board } from "@/lib/issues";
import { runIssue, tb } from "@/lib/bridge";
import { target } from "@/lib/issueAccess";

/** ?p=<key>&show=open|completed|all */
export const GET = userApi(async (req, me) => {
  const t = await target(me, req.nextUrl.searchParams.get("p"));
  const show = req.nextUrl.searchParams.get("show") ?? "open";
  if (t.kind === "remote") return NextResponse.json({ ...(await tb.board(t.email, t.shareId, show)), app: "Taskboard" });
  return NextResponse.json(await t.run(() => board(t.access, show)));
});

/** ?p=<key> with { action: add | update | delete | comment | events, id?, data? } */
export const POST = userApi(async (req, me) => {
  const t = await target(me, req.nextUrl.searchParams.get("p"));
  const b = await req.json();
  const action = String(b.action ?? ""), id = b.id ? String(b.id) : null, data = (b.data ?? {}) as Record<string, unknown>;
  if (t.kind === "remote") return NextResponse.json(await tb.issue(t.email, t.shareId, action, id, data));
  return NextResponse.json(await t.run(() => runIssue(t.access, action, id, data)));
});
