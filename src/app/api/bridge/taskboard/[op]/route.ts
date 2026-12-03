import { NextRequest, NextResponse } from "next/server";
import { HttpError } from "@/lib/errors";
import { answer, verify } from "@/lib/bridge";

export const dynamic = "force-dynamic";

/** Signed calls from Taskboard on behalf of its users (see lib/bridge). */
export async function POST(req: NextRequest, { params }: { params: Promise<{ op: string }> }) {
  try {
    const body = await req.json().catch(() => ({}));
    const b = verify(req.headers.get("x-link-sig"), (body as { payload?: unknown }).payload);
    return NextResponse.json(await answer((await params).op, b));
  } catch (e) {
    if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error("bridge", e);
    return NextResponse.json({ error: "Something went wrong." }, { status: 500 });
  }
}
