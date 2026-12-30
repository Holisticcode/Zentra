import { NextResponse } from "next/server";
import { emailVouched } from "@/lib/identity";
import { HttpError, userApi } from "@/lib/auth";
import { respond } from "@/lib/issues";
import { tb } from "@/lib/bridge";

/** { key: s:<share> | r:<share>, accept } */
export const POST = userApi(async (req, me) => {
  const b = await req.json();
  const key = String(b.key ?? ""), accept = !!b.accept;
  if (key.startsWith("s:") && me.userId) await respond(me.userId, me.name, key.slice(2), accept);
  else if (key.startsWith("r:") && me.email && me.userId && (await emailVouched(me.userId))) await tb.respond(me.email, me.name, key.slice(2), accept);
  else throw new HttpError(400, "Pick a request.");
  return NextResponse.json({ ok: true });
});
