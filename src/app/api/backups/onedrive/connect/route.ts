import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { onedriveAuthUrl, onedriveConfigured } from "@/lib/backup";
import { signToken } from "@/lib/session";

/** Sends an admin to Microsoft to connect this company's OneDrive. */
export const GET = tenantApi(async (_req, me) => {
  if (!onedriveConfigured()) throw new HttpError(400, "OneDrive isn't set up on this server yet (MS_OAUTH_CLIENT_ID).");
  const state = await signToken({ t: "u", tid: me.tenant.id, uid: me.id, v: 0, exp: Math.floor(Date.now() / 1000) + 600 });
  return NextResponse.redirect(onedriveAuthUrl(state));
});
