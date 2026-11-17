import { NextResponse } from "next/server";
import { listTeam } from "@/lib/queries";
import { tenantApi } from "@/lib/auth";
import { removeMember, saveMember } from "@/lib/team";

export const GET = tenantApi(async () => NextResponse.json(await listTeam()));
export const POST = tenantApi(async (req, me) => NextResponse.json(await saveMember(me, await req.json())), { perm: ["cfg_employees", 2] });
export const DELETE = tenantApi(async (req, me) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await removeMember(me, id);
  return NextResponse.json({ ok: true });
}, { perm: ["cfg_employees", 2] });
