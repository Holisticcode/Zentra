import { NextResponse } from "next/server";
import { PLATFORM_COOKIE } from "@/lib/session";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(PLATFORM_COOKIE);
  return res;
}
