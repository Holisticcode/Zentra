import { NextRequest, NextResponse } from "next/server";
import { asSystem } from "@/db";
import { confirmLink, webhookValid } from "@/lib/billing";

/**
 * Cashfree tells us a payment link was paid. We check the signature, then ask Cashfree directly whether the link is paid
 * (confirmLink) instead of trusting the body, so a forged or repeated call can never renew a licence by itself.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!webhookValid(raw, req.headers.get("x-webhook-timestamp"), req.headers.get("x-webhook-signature"))) {
    return NextResponse.json({ error: "Bad signature" }, { status: 401 });
  }
  // The link id is one we generated (zl_ plus 16 hex characters); it appears somewhere in the payload.
  const m = raw.match(/zl_[0-9a-f]{16}/);
  if (m) await asSystem(() => confirmLink(m[0])).catch((e) => console.error("Cashfree webhook", e));
  return NextResponse.json({ ok: true });
}
