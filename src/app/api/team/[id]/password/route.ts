import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { resetMemberPassword } from "@/lib/team";

export const POST = tenantApi<{ params: Promise<{ id: string }> }>(
  async (_req, me, { params }) => NextResponse.json({ password: await resetMemberPassword(me, (await params).id) }),
  { perm: ["cfg_employees", 2] },
);
