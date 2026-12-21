import { createHmac, timingSafeEqual } from "node:crypto";

export type PlaybackClaims = { sid: string; uid: string; rid: string; jti: string; exp: number };

const secret = () => {
  const s = process.env.PLAYBACK_SECRET;
  if (!s || s.length < 32) throw new Error("PLAYBACK_SECRET is not set");
  return s;
};
const b64 = (b: Buffer | string) => Buffer.from(b).toString("base64url");
const sign = (payload: string) => createHmac("sha256", secret()).update(payload).digest();

/** Short-lived playback token: base64url(claims).base64url(HMAC-SHA256). */
export function issueToken(c: PlaybackClaims) {
  const payload = b64(JSON.stringify(c));
  return `${payload}.${b64(sign(payload))}`;
}

export type Verified = { ok: true; claims: PlaybackClaims } | { ok: false; reason: "malformed" | "bad_signature" | "expired"; claims?: PlaybackClaims };

export function verifyToken(token: string | null, now = Date.now()): Verified {
  if (!token) return { ok: false, reason: "malformed" };
  const [payload, sig, extra] = token.split(".");
  if (!payload || !sig || extra !== undefined) return { ok: false, reason: "malformed" };
  const want = sign(payload);
  const got = Buffer.from(sig, "base64url");
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, reason: "bad_signature" };
  let claims: PlaybackClaims;
  try { claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return { ok: false, reason: "malformed" }; }
  if (typeof claims.exp !== "number" || claims.exp <= now) return { ok: false, reason: "expired", claims };
  return { ok: true, claims };
}
