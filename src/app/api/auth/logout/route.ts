import { NextResponse } from "next/server";
import { withTenant } from "@/db";
import { getMe } from "@/lib/auth";
import { signOutToday } from "@/lib/attendance";
import { USER_COOKIE } from "@/lib/session";

export async function POST() {
  const me = await getMe().catch(() => null);
  if (me?.id) await withTenant(me.tenant.id, () => signOutToday(me.id!)).catch(() => {});
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(USER_COOKIE);
  return res;
}
