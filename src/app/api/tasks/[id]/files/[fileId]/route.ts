import fs from "node:fs";
import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { getTask } from "@/lib/tasks";
import { resolveFile } from "@/lib/files";

/** Download (or ?view=1 to open images and PDFs) a file attached to a task you can see. */
export const GET = tenantApi<{ params: Promise<{ id: string; fileId: string }> }>(async (req, me, { params }) => {
  const { id, fileId } = await params;
  if (!(await getTask(me, id))) throw new HttpError(404, "Task not found");
  const [d] = await db.select().from(schema.documents).where(and(eq(schema.documents.id, fileId), eq(schema.documents.folder, `task:${id}`)));
  if (!d?.path) throw new HttpError(404, "File not found");
  const abs = resolveFile(me.tenant.publicId, d.path);
  if (!fs.existsSync(abs)) throw new HttpError(404, "The file is missing on the server.");
  const inline = req.nextUrl.searchParams.get("view") === "1" && /^(image\/(png|jpeg|gif|webp)|application\/pdf)$/.test(d.mime ?? "");
  return new Response(Readable.toWeb(fs.createReadStream(abs)) as ReadableStream, {
    headers: {
      "Content-Type": inline ? d.mime! : "application/octet-stream", "Content-Length": String(fs.statSync(abs).size),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(d.name)}`,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, max-age=3600",
    },
  });
});
