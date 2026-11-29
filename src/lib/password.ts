import crypto from "node:crypto";

const N = 16384, R = 8, P = 1, LEN = 64;

export function hashPassword(pw: string) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, LEN, { N, r: R, p: P });
  return `scrypt$${N}$${R}$${P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export function verifyPassword(pw: string, stored: string | null | undefined) {
  if (!stored) {
    crypto.scryptSync(pw, "timing-pad", LEN, { N, r: R, p: P }); // same work either way
    return false;
  }
  const [alg, n, r, p, salt, hash] = stored.split("$");
  if (alg !== "scrypt") return false;
  const expected = Buffer.from(hash, "base64");
  const got = crypto.scryptSync(pw, Buffer.from(salt, "base64"), expected.length, { N: +n, r: +r, p: +p });
  return crypto.timingSafeEqual(expected, got);
}

/** Readable one-time password, e.g. "Kp7m-Qx4r-Tz9w". */
export function generatePassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const pick = () => Array.from(crypto.randomBytes(4), (b) => chars[b % chars.length]).join("");
  return `${pick()}-${pick()}-${pick()}`;
}

export function passwordProblem(pw: unknown) {
  if (typeof pw !== "string" || pw.length < 10) return "Use at least 10 characters.";
  if (pw.length > 200) return "That password is too long.";
  return null;
}

/** Passwords a platform admin types for someone (e.g. "Welcome 123"): short and easy is allowed. */
export function adminPasswordProblem(pw: unknown) {
  if (typeof pw !== "string" || pw.trim().length < 6) return "Use at least 6 characters.";
  if (pw.length > 200) return "That password is too long.";
  if (pw !== pw.trim()) return "Remove the space at the start or end.";
  return null;
}

export function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString("hex");
}

/** Licence key like "ZN-7K2P-Q9XD-4MTA". */
export function licenceKey() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const part = () => Array.from(crypto.randomBytes(4), (b) => chars[b % chars.length]).join("");
  return `ZN-${part()}-${part()}-${part()}`;
}
