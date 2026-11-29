import { NextResponse } from "next/server";
import { audit, platformApi } from "@/lib/auth";
import { createLicence } from "@/lib/provision";

export const POST = platformApi(async (req, admin) => {
  const b = await req.json();
  const { tenant, password } = await createLicence({
    name: b.name, country: b.country, plan: b.plan, maxUsers: Number(b.maxUsers), validUntil: b.validUntil, notes: b.notes,
    ownerName: b.ownerName, ownerEmail: b.ownerEmail, ownerPassword: typeof b.ownerPassword === "string" ? b.ownerPassword : null,
  });
  await audit(admin.name, "Created licence", tenant.id, `${tenant.name} · ${tenant.plan} · ${tenant.maxUsers} users · until ${tenant.validUntil}`);
  return NextResponse.json({ id: tenant.id, password, ownerEmail: String(b.ownerEmail).trim().toLowerCase() });
});
