import { NextRequest, NextResponse } from "next/server";
import { asSystem } from "@/db";
import { confirmLink, webhookValid } from "@/lib/billing";

/**
 * Razorpay tells us a payment link was paid (event payment_link.paid). We check the signature, then ask Razorpay
 * directly whether the link is paid (confirmLink) instead of trusting the body, so a forged or repeated call can
 * never renew a licence by itself.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!webhookValid(raw, req.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }
  // The link's reference_id is the id we generated (zl_ plus 16 hex characters); it appears in the payload.
  const m = raw.match(/zl_[0-9a-f]{16}/);
  if (m) await asSystem(() => confirmLink(m[0])).catch((e) => console.error("Razorpay webhook", e));
  return NextResponse.json({ ok: true });
}
