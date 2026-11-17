import { NextResponse } from "next/server";
import { count, eq, sql } from "drizzle-orm";
import { db, savepoint, schema } from "@/db";
import { HttpError, tenantApi } from "@/lib/auth";
import { listRoles } from "@/lib/queries";
import { normalizePerms } from "@/lib/permissions";

const R = schema.roles, M = schema.teamMembers;

export const GET = tenantApi(async () => NextResponse.json(await listRoles()));

export const POST = tenantApi(async (req) => {
  const b = await req.json();
  const name = String(b.name ?? "").trim();
  if (!name) throw new HttpError(400, "Give the role a name.");
  const permissions = normalizePerms(b.permissions ?? {});
  try {
    const [row] = await savepoint(() => b.id
      ? db.update(R).set({ name, permissions }).where(eq(R.id, b.id)).returning()
      : db.insert(R).values({ name, permissions }).returning());
    if (!row) throw new HttpError(404, "Role not found");
    // People with this role get the new permissions on their next request; nothing else to do.
    return NextResponse.json(row);
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(400, `There's already a role called "${name}".`);
  }
});

export const DELETE = tenantApi(async (req) => {
  const id = req.nextUrl.searchParams.get("id") ?? "";
  const [{ n }] = await db.select({ n: count() }).from(M).where(eq(M.roleId, id));
  if (n > 0) throw new HttpError(400, `${n} ${n === 1 ? "person has" : "people have"} this role. Give them another role first.`);
  await db.delete(R).where(sql`${R.id} = ${id}`);
  return NextResponse.json({ ok: true });
});
