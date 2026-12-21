import { ApiError, route } from "@/lib/http";
import { checkStream, recordDenial } from "@/lib/playback";
import { getSettings } from "@/lib/settings";
import { getObject, storageDown } from "@/lib/storage";
import { verifyToken } from "@/lib/token";

/**
 * Sandbox CDN edge. The signed token alone is not enough: each request also re-checks the session
 * and the subscription in the database, so a copied link stops working once access ends.
 */
export const GET = route(async (req) => {
  const v = verifyToken(new URL(req.url).searchParams.get("t"));
  if (!v.ok) {
    if (v.reason === "expired") {
      await recordDenial(v.claims?.uid ?? null, null, "token_expired");
      throw new ApiError(403, "token_expired", "This playback link has expired. Press play to get a new one.");
    }
    throw new ApiError(403, "invalid_token", "This playback link is not valid");
  }
  const { sid, uid, jti } = v.claims;
  const settings = await getSettings();
  if (settings.storage_outage) throw storageDown();
  if (settings.cdn_latency_ms > 0) await new Promise((r) => setTimeout(r, Math.min(settings.cdn_latency_ms, 5000)));
  const rend = await checkStream(sid, uid, jti);
  const { mime, bytes } = await getObject(rend!.object_key);

  const size = bytes.length;
  const headers: Record<string, string> = { "content-type": mime, "accept-ranges": "bytes", "cache-control": "private, no-store" };
  const range = req.headers.get("range");
  const m = range?.match(/^bytes=(\d*)-(\d*)$/);
  if (range && !m) return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
  if (m) {
    let start = m[1] ? Number(m[1]) : NaN;
    let end = m[2] ? Number(m[2]) : size - 1;
    if (Number.isNaN(start)) { start = Math.max(0, size - end); end = size - 1; }
    end = Math.min(end, size - 1);
    if (start > end || start >= size) return new Response(null, { status: 416, headers: { ...headers, "content-range": `bytes */${size}` } });
    return new Response(new Uint8Array(bytes.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "content-range": `bytes ${start}-${end}/${size}`, "content-length": String(end - start + 1) },
    });
  }
  return new Response(new Uint8Array(bytes), { headers: { ...headers, "content-length": String(size) } });
});
