import { NextRequest, NextResponse } from "next/server";
import { HttpError } from "@/lib/errors";
import { clientApprove, withShare } from "@/lib/planner";

/** Client approval from a share link (no sign-in). Only that link's project, only in its company. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await req.json().catch(() => ({}));
  try {
    const r = await withShare(token, (share) => clientApprove(share, String(b.day ?? ""), !!b.approved).then(() => true));
    if (!r) return NextResponse.json({ error: "This link isn't valid any more." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
