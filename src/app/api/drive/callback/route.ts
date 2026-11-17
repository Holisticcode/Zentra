import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { finishConnect } from "@/lib/drive";
import { readToken, type UserToken } from "@/lib/session";

export const GET = tenantApi(async (req, me) => {
  const p = req.nextUrl.searchParams;
  const st = await readToken<UserToken>(p.get("state") ?? undefined, "u");
  if (!st || st.tid !== me.tenant.id) throw new HttpError(400, "That Google sign-in expired. Try connecting again.");
  const back = (q: string) => NextResponse.redirect(new URL(`/documents?${q}`, process.env.APP_URL || req.url));
  if (p.get("error")) return back("drive=cancelled");
  await finishConnect(p.get("code") ?? "", me.tenant.name);
  return back("drive=connected");
});
