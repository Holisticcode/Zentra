import { NextResponse } from "next/server";
import { HttpError, tenantApi } from "@/lib/auth";
import { authUrl, driveConfigured } from "@/lib/drive";
import { signToken } from "@/lib/session";

/** Sends an admin to Google to connect the company's Drive. */
export const GET = tenantApi(async (_req, me) => {
  if (!driveConfigured()) throw new HttpError(400, "Google Drive isn't set up on this server yet (GOOGLE_OAUTH_CLIENT_ID).");
  const state = await signToken({ t: "u", tid: me.tenant.id, uid: me.id, v: 0, exp: Math.floor(Date.now() / 1000) + 600 });
  return NextResponse.redirect(authUrl(state));
});
