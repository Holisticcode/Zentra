import { HttpError, can, tenantApi } from "@/lib/auth";
import { exportRows, toFile } from "@/lib/dataio";

const NEEDS: Record<string, string> = { contacts: "leads", calls: "calls", tasks: "tasks", attendance: "team", revenue: "insights", employees: "cfg_employees", master: "cfg_master" };

export const GET = tenantApi(async (req, me) => {
  const p = req.nextUrl.searchParams;
  const type = p.get("type") ?? "";
  if (!NEEDS[type]) throw new HttpError(400, "Unknown export");
  if (!can(me, NEEDS[type], NEEDS[type].startsWith("cfg_") ? 2 : 1)) throw new HttpError(403, "Your role doesn't include that data.");
  const rows = await exportRows(type, p.get("from") || undefined, p.get("to") || undefined);
  const f = await toFile(rows, p.get("format") === "xlsx" ? "xlsx" : "csv", type);
  return new Response(new Uint8Array(f.body), { headers: { "Content-Type": f.type, "Content-Disposition": `attachment; filename="zentra-${type}-${new Date().toISOString().slice(0, 10)}.${f.ext}"` } });
});
