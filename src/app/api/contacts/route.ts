import { NextResponse } from "next/server";
import { listContacts } from "@/lib/queries";
import { ingestLead } from "@/lib/ingest";
import { updateContact } from "@/lib/workflow";
import { can, tenantApi } from "@/lib/auth";

export const dynamic = "force-dynamic";

export const GET = tenantApi(async (req) => NextResponse.json(await listContacts(Object.fromEntries(req.nextUrl.searchParams))), { perm: ["leads"] });

export const POST = tenantApi(async (req, me) => {
  const body = await req.json();
  if (!body.fullName?.trim()) return NextResponse.json({ error: "Add a name to save this lead." }, { status: 400 });
  const { contact, status } = await ingestLead({
    source: body.source || "Manual",
    fullName: body.fullName, email: body.email, phone: body.phone, course: body.course,
    enquirySource: body.enquirySource,
  }, me.name, can(me, "leads", 2) ? undefined : me.id);
  const extra: Record<string, unknown> = {};
  if (body.ownerId) extra.ownerId = body.ownerId;
  if (status === "created" && body.stage && body.stage !== "New") extra.stage = body.stage;
  const c = Object.keys(extra).length ? await updateContact(contact.id, extra, me.name) : contact;
  return NextResponse.json({ ...c, _status: status });
}, { perm: ["leads"] });
