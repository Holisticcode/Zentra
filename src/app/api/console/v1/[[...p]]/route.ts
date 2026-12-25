// Holistic Console connector. Answers 404 to everyone until CONSOLE_SECRET is set.
import { NextRequest, NextResponse } from "next/server";
import { HttpError, audit, setPlatformCookie, setUserCookie } from "@/lib/auth";
import * as K from "@/lib/console";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ p?: string[] }> };
const json = (status: number, o: unknown) => NextResponse.json(o, { status, headers: { "Cache-Control": "no-store" } });
const origin = (req: NextRequest) => (process.env.APP_URL || "").replace(/\/$/, "") || req.nextUrl.origin;

async function handle(req: NextRequest, ctx: Ctx) {
  if (!K.enabled()) return json(404, { error: "Not found" });
  const parts = (await ctx.params).p || [], method = req.method.toUpperCase();
  try {
    // the one-time sign-in link (its token is the proof, no signature)
    if (parts.length === 1 && parts[0] === "enter" && method === "GET") {
      const p = K.readOneTime(req.nextUrl.searchParams.get("t") || "");
      if (!p) return new NextResponse("This sign-in link has expired or was already used. Open it again from Holistic Console.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      const a = await K.consoleAdmin(), to = p.kind === "platform" ? "/platform" : "/";
      // A page that moves on by itself: the platform cookie is SameSite=Strict, so it must be sent from Zentra's own page, not a redirect from the console.
      const res = new NextResponse(`<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${to}"><title>Opening Zentra…</title><p style="font:16px system-ui;margin:40px">Opening Zentra… <a href="${to}">Continue</a></p><script>location.replace(${JSON.stringify(to)})</script>`,
        { status: 200, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
      if (p.kind === "platform") await setPlatformCookie(res, { aid: a.id, v: a.sessionVersion });
      else { await setUserCookie(res, { tid: p.tid!, uid: null, imp: a.id, v: a.sessionVersion }, 2 * 3600); await audit(K.ACTOR, "Opened workspace as support", p.tid!); }
      return res;
    }
    const body = method === "GET" ? "" : await req.text();
    if (!K.signedOk(method, req.nextUrl.pathname + req.nextUrl.search, body, req.headers.get("x-console-time"), req.headers.get("x-console-sign"))) return json(401, { error: "Not signed by Holistic Console." });
    let b: Record<string, unknown> = {}; if (body) { try { b = JSON.parse(body); } catch { return json(400, { error: "Bad JSON." }); } }
    const [a, id, sub, uid, what] = parts;
    if (a === "info" && method === "GET") return json(200, { app: "zentra", name: "Zentra", version: 1, seatsLabel: "users", features: ["create", "update", "suspend", "payments", "open", "open-admin"] });
    if (a === "open-admin" && method === "POST") return json(200, { url: await K.openUrl(origin(req), null) });
    if (a === "licences") {
      if (!id && method === "GET") return json(200, { licences: await K.list() });
      if (!id && method === "POST") return json(201, await K.create(b));
      if (id && !sub && method === "GET") return json(200, { licence: await K.one(id) });
      if (id && !sub && method === "PATCH") return json(200, { licence: await K.update(id, b) });
      if (id && !sub && method === "DELETE") { await K.remove(id, b.confirm); return json(200, { ok: true }); }
      if (id && sub === "users" && !uid && method === "GET") return json(200, { users: await K.people(id) });
      if (id && sub === "users" && uid && what === "password" && method === "GET") return json(200, await K.showPassword(id, uid));
      if (id && sub === "users" && uid && what === "password" && method === "POST") return json(200, { login: await K.resetPassword(id, uid) });
      if (id && sub === "users" && uid && what === "set-password" && method === "POST") return json(200, { login: await K.setPassword(id, uid, b.password) });
      if (id && sub === "users" && uid && what === "username" && method === "POST") return json(200, { login: await K.setUsername(id, uid, b.username) });
      if (id && sub === "users" && uid && what === "password-check" && method === "POST") return json(200, { current: await K.checkPassword(id, uid, b.password) });
      if (id && sub === "payments" && method === "POST") return json(200, { licence: await K.pay(id, b) });
      if (id && sub === "open" && method === "POST") return json(200, { url: await K.openUrl(origin(req), id) });
    }
    return json(404, { error: "Not found" });
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error("[console connector]", e); return json(500, { error: "Something went wrong in Zentra." });
  }
}
export const GET = handle, POST = handle, PATCH = handle, DELETE = handle;
