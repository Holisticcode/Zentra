import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { asSystem, db, schema } from "@/db";
import { clientIp, recordFailure, throttle } from "@/lib/auth";
import { HttpError } from "@/lib/errors";
import { gatewayReady, createPaymentLink, isFrequency } from "@/lib/billing";

/** Public: starts an online payment for a company (found by its public id). Returns Cashfree's hosted payment page. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ key: string }> }) {
  const key = clientIp(req);
  const wait = throttle("pay:" + key);
  if (wait) return NextResponse.json({ error: "Too many tries. Please wait " + wait + " minutes." }, { status: 429 });
  recordFailure("pay:" + key);
  const { key: publicId } = await params;
  const b = await req.json().catch(() => ({}));
  try {
    if (b.frequency !== "one_time" && !isFrequency(b.frequency)) throw new HttpError(400, "Choose how often you want to pay.");
    if (!gatewayReady()) throw new HttpError(503, "Online payment isn't switched on yet. Please pay by bank transfer.");
    const out = await asSystem(async () => {
      const [t] = await db.select().from(schema.tenants).where(eq(schema.tenants.publicId, publicId));
      if (!t) throw new HttpError(404, "Payment page not found.");
      return createPaymentLink(t, b.frequency, { name: String(b.name ?? ""), email: String(b.email ?? ""), phone: String(b.phone ?? "") });
    });
    return NextResponse.json(out);
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong. Try again." }, { status: 500 });
  }
}
