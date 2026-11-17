import { and, eq, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { sendStoredFile } from "@/lib/files";

/** Download (or ?view=1 to open images/PDFs) a file attached to a day of this project's plan. */
export const GET = tenantApi<{ params: Promise<{ id: string; fileId: string }> }>(async (req, me, { params }) => {
  const { id, fileId } = await params;
  const [d] = await db.select().from(schema.documents).where(and(eq(schema.documents.id, fileId), like(schema.documents.folder, `plan:${id}:%`)));
  if (!d?.path) throw new HttpError(404, "File not found");
  return sendStoredFile(me.tenant.publicId, d, req.nextUrl.searchParams.get("view") === "1");
});
