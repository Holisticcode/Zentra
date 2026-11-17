import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, savepoint, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { listMaster } from "@/lib/queries";
import { MASTER_KINDS } from "@/lib/defaults";

const I = schema.masterItems;
const KINDS = MASTER_KINDS.map((k) => k.kind);

export const GET = tenantApi(async (req) => NextResponse.json(await listMaster(req.nextUrl.searchParams.get("kind") ?? undefined)));

export const POST = tenantApi(async (req) => {
  const b = await req.json();
  const name = String(b.name ?? "").trim();
  if (!name) throw new HttpError(400, "Add a name.");
  if (!b.id && !KINDS.includes(b.kind)) throw new HttpError(400, "Unknown list.");
  const data = b.data && typeof b.data === "object" ? b.data : {};
  if (b.kind === "shift" || data.start) {
    if (!/^\d{2}:\d{2}$/.test(data.start ?? "") || !/^\d{2}:\d{2}$/.test(data.end ?? "")) throw new HttpError(400, "Give the shift a start and end time.");
  }
  try {
    const [row] = await savepoint(() => b.id
      ? db.update(I).set({ name, data, active: b.active ?? true, sort: Number(b.sort) || 0 }).where(eq(I.id, b.id)).returning()
      : db.insert(I).values({ kind: b.kind, name, data, sort: Number(b.sort) || 0 }).returning());
    return NextResponse.json(row);
  } catch {
    throw new HttpError(400, `"${name}" is already in this list.`);
  }
}, { perm: ["cfg_master", 2] });

export const DELETE = tenantApi(async (req) => {
  const id = req.nextUrl.searchParams.get("id");
  if (id) await db.delete(I).where(eq(I.id, id));
  return NextResponse.json({ ok: true });
}, { perm: ["cfg_master", 2] });
