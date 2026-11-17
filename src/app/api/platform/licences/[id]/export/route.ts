import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { HttpError, audit, platformApi } from "@/lib/auth";
import { exportCompany } from "@/lib/platform";

export const GET = platformApi<{ params: Promise<{ id: string }> }>(async (_req, admin, { params }) => {
  const id = Number((await params).id);
  const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.id, id));
  if (!t) throw new HttpError(404, "Licence not found");
  const data = await exportCompany(t);
  await audit(admin.name, "Exported company data", id, `${data.contacts.length} contacts`);
  const slug = t.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": `attachment; filename="${slug}-${new Date().toISOString().slice(0, 10)}.json"` },
  });
});
