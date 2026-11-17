import { NextRequest, NextResponse } from "next/server";
import { and, eq, like } from "drizzle-orm";
import { db, schema } from "@/db";
import { sendStoredFile } from "@/lib/files";
import { withShare } from "@/lib/planner";

/** A file from the shared project's plan, for the client holding the link. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string; fileId: string }> }) {
  const { token, fileId } = await params;
  const res = await withShare(token, async (share) => {
    const [d] = await db.select().from(schema.documents).where(and(eq(schema.documents.id, fileId), like(schema.documents.folder, `plan:${share.projectId}:%`)));
    return d?.path ? sendStoredFile(share.publicId, d, req.nextUrl.searchParams.get("view") === "1") : null;
  });
  return res ?? NextResponse.json({ error: "File not found" }, { status: 404 });
}
