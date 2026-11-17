import { NextResponse } from "next/server";
import { sendTestEmail } from "@/lib/email";
import { tenantApi } from "@/lib/auth";

export const POST = tenantApi(async (req) => {
  const { to } = await req.json();
  try { await sendTestEmail(to); return NextResponse.json({ ok: true }); }
  catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 }); }
});
