import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { parseFile } from "@/lib/dataio";
import { MAX_UPLOAD } from "@/lib/files";

/** Reads an Excel (.xlsx) or CSV file for the lead uploader. Nothing is saved. */
export const POST = tenantApi(async (req) => {
  const file = (await req.formData()).get("file");
  if (!(file instanceof File)) throw new HttpError(400, "Choose a file.");
  if (file.size > MAX_UPLOAD) throw new HttpError(400, "Files can be up to 10 MB.");
  return NextResponse.json(await parseFile(file));
});
