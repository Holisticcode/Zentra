import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, platformApi } from "@/lib/auth";

export const PATCH = platformApi(async (req, admin) => {
  const name = String((await req.json()).name ?? "").trim();
  if (!name) throw new HttpError(400, "Add your name.");
  await db.update(schema.platformAdmins).set({ name }).where(eq(schema.platformAdmins.id, admin.id));
  return NextResponse.json({ ok: true });
});
