import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { createGroup, listChannels, listPeople, openDirect } from "@/lib/chat";

/** Your conversations, plus everyone in this company with their presence. */
export const GET = tenantApi(async (_req, me) => {
  const [channels, people] = await Promise.all([listChannels(me), listPeople()]);
  return NextResponse.json({ channels, people });
});
export const POST = tenantApi(async (req, me) => {
  const b = await req.json();
  const c = b.kind === "group" ? await createGroup(me, String(b.name ?? ""), Array.isArray(b.memberIds) ? b.memberIds.map(String) : []) : await openDirect(me, String(b.memberId ?? ""));
  return NextResponse.json(c);
});
