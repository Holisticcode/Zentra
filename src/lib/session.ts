// Signed session tokens. Web Crypto only, so this works in middleware (Edge) and in Node.
export const USER_COOKIE = "zentra_session";
export const PLATFORM_COOKIE = "zentra_platform";

/** Company user (uid) or platform support visiting a company (imp = platform admin id). */
export type UserToken = { t: "u"; tid: number; uid: string | null; imp?: string; v: number; exp: number };
export type PlatformToken = { t: "p"; aid: string; v: number; exp: number };

const enc = new TextEncoder();
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 16) {
    if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set (32+ random characters).");
    return "dev-only-secret-change-me-please";
  }
  return s;
}
let keyPromise: Promise<CryptoKey> | null = null;
const key = () => (keyPromise ??= crypto.subtle.importKey("raw", enc.encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]));

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

export async function signToken(payload: UserToken | PlatformToken) {
  const body = b64url(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", await key(), enc.encode(body)));
  return `${body}.${b64url(sig)}`;
}

export async function readToken<T extends UserToken | PlatformToken>(token: string | undefined, kind: T["t"]): Promise<T | null> {
  if (!token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  try {
    const ok = await crypto.subtle.verify("HMAC", await key(), unb64url(sig), enc.encode(body));
    if (!ok) return null;
    const p = JSON.parse(new TextDecoder().decode(unb64url(body)));
    if (p?.t !== kind || typeof p.exp !== "number" || p.exp < Date.now() / 1000) return null;
    return p as T;
  } catch {
    return null;
  }
}

export const DAY = 86400;
