import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { saveStatuses, statuses } from "@/lib/issues";

export const GET = tenantApi(async () => NextResponse.json(await statuses()), { perm: ["issues", 1] });
export const PUT = tenantApi(async (req) => {
  return NextResponse.json(await saveStatuses((await req.json()).statuses));
}, { perm: ["issues", 2] });
