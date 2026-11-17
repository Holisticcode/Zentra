import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { backupDir } from "@/lib/platform";

export const GET = platformApi(async (req, admin) => {
  const name = req.nextUrl.searchParams.get("name") ?? "";
  if (!/^[\w.-]+\.sql\.gz$/.test(name)) throw new HttpError(400, "Unknown backup");
  const file = path.join(backupDir(), name);
  if (!fs.existsSync(file)) throw new HttpError(404, "Backup not found");
  await audit(admin.name, "Downloaded database backup", null, name);
  return new Response(Readable.toWeb(fs.createReadStream(file)) as ReadableStream, {
    headers: { "Content-Type": "application/gzip", "Content-Disposition": `attachment; filename="${name}"`, "Content-Length": String(fs.statSync(file).size) },
  });
});
