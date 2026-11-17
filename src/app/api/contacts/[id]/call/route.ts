import { NextResponse } from "next/server";
import { logCall } from "@/lib/workflow";
import { getContactDetail } from "@/lib/queries";
import { tenantApi } from "@/lib/auth";
type Ctx = { params: Promise<{ id: string }> };

export const POST = tenantApi<Ctx>(async (req, me, { params }) => {
  const { id } = await params;
  await logCall(id, await req.json(), me.name);
  return NextResponse.json(await getContactDetail(id));
});
