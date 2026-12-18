import { NextRequest, NextResponse } from "next/server";
import { PLATFORM_COOKIE, USER_COOKIE, readToken, type PlatformToken, type UserToken } from "@/lib/session";

// Quick signature check only; every page and API call re-checks the user, company and licence in the database.
const PUBLIC = [/^\/login$/, /^\/privacy$/, /^\/share\/plan\/[A-Za-z0-9_-]+$/, /^\/api\/share\/plan\//, /^\/platform\/login$/, /^\/api\/auth\//, /^\/api\/platform\/auth\//, /^\/api\/webhooks\//, /^\/pay\/[^/]+$/, /^\/api\/pay\/[^/]+$/, /^\/api\/logo\//, /^\/api\/v1\//, /^\/api\/bridge\//, /^\/api\/console\/v1\//, /^\/(?:sw\.js|manifest\.webmanifest|offline\.html)$/];

/** The phone app sends its session as a bearer token (API calls only). */
const bearer = (req: NextRequest) => {
  if (!req.nextUrl.pathname.startsWith("/api/")) return undefined;
  const h = req.headers.get("authorization") ?? "";
  return h.startsWith("Bearer ") ? h.slice(7).trim() : undefined;
};

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();

  const platform = pathname === "/platform" || pathname.startsWith("/platform/") || pathname.startsWith("/api/platform/");
  const ok = platform
    ? await readToken<PlatformToken>(req.cookies.get(PLATFORM_COOKIE)?.value, "p")
    : await readToken<UserToken>(req.cookies.get(USER_COOKIE)?.value ?? bearer(req), "u");
  if (ok) return NextResponse.next();
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  // Next.js puts its internal address here; the web-server site file maps it back to the public domain.
  return NextResponse.redirect(new URL(platform ? "/platform/login" : "/login", req.url));
}
export const config = { matcher: ["/((?!_next|favicon.ico|.*\\.(?:png|svg|ico)$).*)"] };
