import { NextResponse } from "next/server";
import { HttpError, can, tenantApi } from "@/lib/auth";
import { importLeads } from "@/lib/leadimport";
import type { ImportOptions, ImportRow } from "@/lib/leadimport-shared";

/**
 * Lead uploader. Body: { rows: [{ fields, extras, line }], options, dryRun }.
 * With dryRun nothing is saved; the reply says how many would be created / updated and lists problems.
 */
export const POST = tenantApi(async (req, me) => {
  const b = (await req.json()) as { rows: ImportRow[]; options: ImportOptions; dryRun?: boolean };
  if (!Array.isArray(b.rows)) throw new HttpError(400, "No rows to import.");
  const o = b.options ?? ({} as ImportOptions);
  const options: ImportOptions = {
    dateOrder: o.dateOrder === "mdy" ? "mdy" : "dmy", existing: o.existing === "skip" ? "skip" : "update",
    keepExtras: o.keepExtras !== false, owners: o.owners && typeof o.owners === "object" ? o.owners : {}, fileName: String(o.fileName ?? "").slice(0, 120),
  };
  return NextResponse.json(await importLeads(b.rows, options, { canAddEmployees: can(me, "cfg_employees", 2), dryRun: !!b.dryRun, actor: me.name }));
});
