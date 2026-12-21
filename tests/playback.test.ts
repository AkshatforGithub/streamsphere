import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as authorize from "@/app/api/playback/authorize/route";
import * as heartbeat from "@/app/api/playback/[id]/heartbeat/route";
import * as stop from "@/app/api/playback/[id]/stop/route";
import * as stream from "@/app/api/stream/route";
import * as progress from "@/app/api/progress/route";
import { pool, q1 } from "@/lib/db";
import { setSetting } from "@/lib/settings";
import { issueToken } from "@/lib/token";
import { call, ctx, req, resetDb } from "./helpers";

const play = (user: string, episode_id: string, device_id: string) => call(authorize, user, { episode_id, device_id });
const fetchStream = async (url: string, range = "bytes=0-99") => {
  const r = await stream.GET(new Request(`http://test${url}`, { headers: { range } }), ctx({}) as never);
  return { status: r.status, r, json: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
};
const endAll = () => pool.query("UPDATE playback_sessions SET status = 'ended' WHERE status = 'active'");

describe("playback authorization", () => {
  beforeAll(resetDb);
  beforeEach(endAll);

  it("authorizes a live subscriber and serves byte ranges", async () => {
    const a = await play("u-mira", "t-undertow-e2", "d-mira-tv");
    expect(a.status).toBe(201);
    expect(a.json.resume_s).toBeCloseTo(17.6);
    expect(a.json.screens).toEqual({ used: 1, max: 2 });
    const s = await fetchStream(a.json.stream_url);
    expect(s.status).toBe(206);
    expect(s.r.headers.get("content-range")).toMatch(/^bytes 0-99\/\d+$/);
    expect((await s.r.arrayBuffer()).byteLength).toBe(100);
  });

  it("denies an expired plan and a title above the plan tier, and records why", async () => {
    const lena = await play("u-lena", "t-saffron-street-e1", "d-lena-tablet");
    expect(lena.status).toBe(403);
    expect(lena.json.error.code).toBe("subscription_inactive");
    const theo = await play("u-theo", "t-undertow-e1", "d-theo-laptop");
    expect(theo.json.error.code).toBe("plan_tier");
    expect((await play("u-theo", "t-undertow-e1", "d-mira-tv")).status).toBe(404);
    const d = await q1<{ n: number }>("SELECT count(*)::int AS n FROM playback_denials WHERE at > now() - interval '1 minute'");
    expect(d!.n).toBe(2);
  });

  it("enforces the screen limit, also when two devices start at the same moment", async () => {
    expect((await play("u-mira", "t-last-caravan-e1", "d-mira-tv")).status).toBe(201);
    expect((await play("u-mira", "t-night-crossing-e3", "d-mira-phone")).status).toBe(201);
    const third = await play("u-mira", "t-whiteout-e1", "d-mira-laptop");
    expect(third.status).toBe(409);
    expect(third.json.error.code).toBe("screen_limit");
    // Restarting on a device already playing replaces that session instead of taking a new screen.
    expect((await play("u-mira", "t-whiteout-e1", "d-mira-tv")).status).toBe(201);

    await endAll();
    const both = await Promise.all([play("u-theo", "t-whiteout-e1", "d-theo-laptop"), play("u-theo", "t-whiteout-e1", "d-theo-phone")]);
    expect(both.map((b) => b.status).sort()).toEqual([201, 409]);
  });

  it("capstone: an old link stops working the moment the subscription lapses", async () => {
    const a = await play("u-nia", "t-the-hollow-e1", "d-nia-phone");
    expect((await fetchStream(a.json.stream_url)).status).toBe(206);
    await pool.query("UPDATE subscriptions SET current_period_end = now() - interval '1 second' WHERE id = 's-nia'");
    const replay = await fetchStream(a.json.stream_url);
    expect(replay.status).toBe(403);
    expect(replay.json.error.code).toBe("subscription_inactive");
    const hb = await heartbeat.POST(req("POST", "/x", "u-nia", {}), ctx({ id: a.json.session_id }) as never);
    expect(hb.status).toBe(403);
    expect((await q1("SELECT status FROM playback_sessions WHERE id = $1", [a.json.session_id]))!.status).toBe("revoked");
    await pool.query("UPDATE subscriptions SET current_period_end = now() + interval '28 days' WHERE id = 's-nia'");
    // Renewing does not bring the old link back: the session it belonged to is closed.
    expect((await fetchStream(a.json.stream_url)).json.error.code).toBe("session_ended");
  });

  it("rejects stopped, timed-out, expired and tampered links", async () => {
    const a = await play("u-mira", "t-kite-season-e1", "d-mira-laptop");
    const sid = a.json.session_id;
    const [payload, sig] = a.json.token.split(".");
    const tampered = await fetchStream(`/api/stream?t=${payload}x.${sig}`);
    expect(tampered.json.error.code).toBe("invalid_token");
    const s = await q1<{ jti: string; rendition_id: string }>("SELECT jti, rendition_id FROM playback_sessions WHERE id = $1", [sid]);
    const old = issueToken({ sid, uid: "u-mira", rid: s!.rendition_id, jti: s!.jti, exp: Date.now() - 1000 });
    expect((await fetchStream(`/api/stream?t=${old}`)).json.error.code).toBe("token_expired");
    const forged = issueToken({ sid, uid: "u-mira", rid: s!.rendition_id, jti: "other", exp: Date.now() + 60000 });
    expect((await fetchStream(`/api/stream?t=${forged}`)).json.error.code).toBe("token_replay");

    await pool.query("UPDATE playback_sessions SET last_heartbeat = now() - interval '3 minutes' WHERE id = $1", [sid]);
    expect((await fetchStream(a.json.stream_url)).json.error.code).toBe("session_ended");
    expect((await q1("SELECT status FROM playback_sessions WHERE id = $1", [sid]))!.status).toBe("expired");

    const b = await play("u-mira", "t-kite-season-e1", "d-mira-laptop");
    expect((await stop.POST(req("POST", "/x", "u-mira"), ctx({ id: b.json.session_id }) as never)).status).toBe(200);
    expect((await fetchStream(b.json.stream_url)).status).toBe(403);
  });

  it("heartbeats keep the session alive and renew a token close to expiry", async () => {
    const a = await play("u-mira", "t-dark-sky-e1", "d-mira-phone");
    await pool.query("UPDATE playback_sessions SET token_expires_at = now() + interval '30 seconds' WHERE id = $1", [a.json.session_id]);
    const hb = await heartbeat.POST(req("POST", "/x", "u-mira", { position_s: 3, client_seq: Date.now() }), ctx({ id: a.json.session_id }) as never);
    const j = await hb.json();
    expect(hb.status).toBe(200);
    expect(j.token).toBeTruthy();
    expect(j.progress.applied).toBe(true);
    expect((await fetchStream(j.stream_url)).status).toBe(206);
    expect((await heartbeat.POST(req("POST", "/x", "u-theo", {}), ctx({ id: a.json.session_id }) as never)).status).toBe(404);
  });

  it("syncs progress across devices and ignores stale or repeated updates", async () => {
    const tv = await play("u-mira", "t-pilgrim-road-e1", "d-mira-tv");
    const phone = await play("u-mira", "t-pilgrim-road-e1", "d-mira-phone");
    const send = (sid: string, position_s: number, client_seq: number, user = "u-mira") => call(progress, user, { session_id: sid, position_s, client_seq });
    expect((await send(tv.json.session_id, 6, 1000)).json.applied).toBe(true);
    expect((await send(phone.json.session_id, 9, 2000)).json.applied).toBe(true);
    const late = await send(tv.json.session_id, 7, 1500);
    expect(late.json).toMatchObject({ applied: false, position_s: 9 });
    expect((await send(tv.json.session_id, 7, 2000)).json.applied).toBe(false);
    const done = await send(phone.json.session_id, 19.5, 3000);
    expect(done.json).toMatchObject({ applied: true, completed: true });
    expect((await send(tv.json.session_id, 5, 4000, "u-theo")).status).toBe(404);
    expect((await send(tv.json.session_id, -1, 5000)).status).toBe(400);
  });

  it("returns a safe 503 while media storage is down", async () => {
    const a = await play("u-mira", "t-last-caravan-e1", "d-mira-tv");
    await setSetting("storage_outage", true);
    const s = await fetchStream(a.json.stream_url);
    await setSetting("storage_outage", false);
    expect(s.status).toBe(503);
    expect(s.json.error.code).toBe("storage_unavailable");
  });
});
