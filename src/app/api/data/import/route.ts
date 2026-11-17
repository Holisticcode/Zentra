import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { importRows } from "@/lib/dataio";

export const POST = tenantApi(async (req, me) => {
  const { type, rows } = await req.json();
  if (!Array.isArray(rows) || rows.length > 10000) throw new HttpError(400, "Send up to 10,000 rows.");
  return NextResponse.json(await importRows(String(type), rows, me.id));
}, { perm: ["data", 2] });
