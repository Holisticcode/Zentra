import { NextResponse } from "next/server";
import { v1Api } from "@/lib/apikeys";
import { recordCall } from "@/lib/calls";

/** POST a call from a dialler, telephony provider or AI calling agent. See Settings → API & integrations. */
export const POST = v1Api(async (req) => {
  const b = await req.json().catch(() => null);
  if (!b) return NextResponse.json({ error: "Send JSON" }, { status: 400 });
  const r = await recordCall({ ...b, provider: b.provider || "api" }, b.agentName || "Integration");
  return NextResponse.json(r, { status: r.duplicate ? 200 : 201 });
});
