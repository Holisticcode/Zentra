import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { finishOnedrive } from "@/lib/backup";
import { readToken, type UserToken } from "@/lib/session";

export const GET = tenantApi(async (req, me) => {
  const p = req.nextUrl.searchParams;
  const st = await readToken<UserToken>(p.get("state") ?? undefined, "u");
  if (!st || st.tid !== me.tenant.id) throw new HttpError(400, "That Microsoft sign-in expired, or you switched company. Try connecting again.");
  const back = (q: string) => NextResponse.redirect(new URL(`/settings?tab=backups&${q}`, process.env.APP_URL || req.url));
  if (p.get("error")) return back("onedrive=cancelled");
  await finishOnedrive(p.get("code") ?? "", me.tenant.id);
  return back("onedrive=connected");
});
