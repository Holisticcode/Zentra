import fs from "node:fs";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { membership } from "@/lib/chat";
import { resolveFile } from "@/lib/files";

/** Download a file shared in a conversation — only for that conversation's members. */
export const GET = tenantApi<{ params: Promise<{ id: string }> }>(async (req, me, { params }) => {
  const [d] = await db.select().from(schema.documents).where(eq(schema.documents.id, (await params).id));
  if (!d?.folder?.startsWith("chat:")) throw new HttpError(404, "File not found");
  await membership(me, d.folder.slice(5));
  const abs = resolveFile(me.tenant.publicId, d.path ?? "");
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
