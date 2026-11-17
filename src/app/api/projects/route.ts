import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";

const P = schema.projects;
export const GET = tenantApi(async () => NextResponse.json(await db.select().from(P).orderBy(asc(P.name))));
export const POST = tenantApi(async (req) => {
  const b = await req.json();
  const name = String(b.name ?? "").trim();
  if (!name) throw new HttpError(400, "Name the project.");
  const data = { name, color: b.color || "#5B47E0", description: b.description || null, archived: Boolean(b.archived) };
  const [p] = b.id ? await db.update(P).set(data).where(eq(P.id, b.id)).returning() : await db.insert(P).values(data).returning();
  return NextResponse.json(p);
}, { perm: ["tasks", 2] });
export const DELETE = tenantApi(async (req) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await db.delete(P).where(eq(P.id, id));
  return NextResponse.json({ ok: true });
}, { perm: ["tasks", 2] });
