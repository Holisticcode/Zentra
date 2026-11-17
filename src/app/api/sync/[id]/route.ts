import { NextResponse } from "next/server";
import { deliverSyncEvent } from "@/lib/sync";
import { tenantApi } from "@/lib/auth";

export const POST = tenantApi<{ params: Promise<{ id: string }> }>(async (_req, _me, { params }) => {
  const { id } = await params;
  return NextResponse.json(await deliverSyncEvent(id));
});
