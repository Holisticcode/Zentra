import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { currentTenantId, db, schema } from "@/db";
import { tenantApi } from "@/lib/auth";

export const POST = tenantApi(async () => {
  await db.update(schema.settings).set({ driveRefreshToken: null, driveAccount: null, driveFolderId: null }).where(eq(schema.settings.tenantId, currentTenantId()));
  return NextResponse.json({ ok: true });
});
