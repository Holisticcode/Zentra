import { NextResponse } from "next/server";
import { tenantApi } from "@/lib/auth";
import { runOnedriveBackup } from "@/lib/backup";

/** Back this company up to OneDrive now. */
export const POST = tenantApi(async (_req, me) => NextResponse.json({ status: await runOnedriveBackup(me.tenant.id, me.tenant.name, me.tenant.publicId) }));
