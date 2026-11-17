import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { generatePassword, hashPassword } from "@/lib/password";

const A = schema.platformAdmins;

export const POST = platformApi(async (req, admin) => {
  const b = await req.json();
  const name = String(b.name ?? "").trim(), email = String(b.email ?? "").trim().toLowerCase();
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Add a name and a valid email.");
  const [dup] = await db.select({ id: A.id }).from(A).where(sql`lower(${A.email}) = ${email}`);
  if (dup) throw new HttpError(400, "That email is already a platform admin.");
  const password = generatePassword();
  await db.insert(A).values({ name, email, passwordHash: hashPassword(password) });
  await audit(admin.name, "Added platform admin", null, `${name} <${email}>`);
  return NextResponse.json({ password, email, name });
});
