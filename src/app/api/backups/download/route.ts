import { tenantApi } from "@/lib/auth";
import { buildBackup } from "@/lib/backup";

/** Download a backup of this company right now (no OneDrive needed). */
export const GET = tenantApi(async (_req, me) => {
  const f = await buildBackup(me.tenant.id, me.tenant.name, me.tenant.publicId);
  return new Response(new Uint8Array(f.buffer), { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${f.name}"`, "Cache-Control": "no-store" } });
});
