import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { getSettings } from "@/lib/settings";
import { tenantForPublicId } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** Public logo for a company's emails: its uploaded logo, or the Zentra mark. */
export async function GET(_: Request, { params }: { params: Promise<{ publicId: string }> }) {
  const t = await tenantForPublicId((await params).publicId);
  const logo = t ? await withTenant(t.id, async () => (await getSettings()).logoDataUrl) : null;
  const m = logo?.match(/^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,(.+)$/);
  if (m) {
    return new NextResponse(Buffer.from(m[2], "base64"), {
      headers: { "Content-Type": m[1], "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
    });
  }
  return new NextResponse(null, { status: 307, headers: { Location: "/zentra-mark.png" } });
}
