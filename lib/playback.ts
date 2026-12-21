import { z } from "zod";
import { pool, q, q1, tx, type Db } from "./db";
import { ApiError, notFound } from "./http";
import { liveSub, LIVE_SQL } from "./entitlements";
import { issueToken } from "./token";
import type { User } from "./auth";

export const TOKEN_TTL_S = 300;
export const HEARTBEAT_GRACE_S = 120;

const DENIALS = new Set(["subscription_inactive", "plan_tier", "screen_limit", "token_replay", "token_expired", "session_ended"]);

export async function recordDenial(userId: string | null, episodeId: string | null, reason: string) {
  await pool.query("INSERT INTO playback_denials (user_id, episode_id, reason) VALUES ($1, $2, $3)", [userId, episodeId, reason]).catch(() => {});
}

/** Ends this user's sessions that stopped sending heartbeats. One statement, safe to run anywhere. */
export async function expireStale(db: Db, userId?: string) {
  const r = await db.query(
    `UPDATE playback_sessions SET status = 'expired', ended_at = now(), ended_reason = 'no heartbeat'
      WHERE status = 'active' AND last_heartbeat < now() - make_interval(secs => $2) AND ($1::text IS NULL OR user_id = $1)`,
    [userId ?? null, HEARTBEAT_GRACE_S],
  );
  return r.rowCount ?? 0;
}

const AuthorizeInput = z.object({
  episode_id: z.string().min(1),
  device_id: z.string().min(1),
  profile: z.enum(["720p", "480p", "360p"]).optional(),
});

/**
 * Decides whether this user may play this episode on this device now. Every check runs on the server,
 * under a lock on the subscription row so two devices starting at once can't both take the last screen.
 */
export async function authorize(user: User, input: unknown) {
  const b = AuthorizeInput.parse(input);
  try {
    return await tx(async (c) => {
      const device = await q1("SELECT id, name FROM devices WHERE id = $1 AND user_id = $2", [b.device_id, user.id], c);
      if (!device) throw notFound("Device");
      const sub = await liveSub(user.id, c, true);
      if (!sub) throw new ApiError(403, "subscription_inactive", "Your plan isn't active. Renew it to keep watching.");
      const ep = await q1<{ title_status: string; tier_required: number; title: string; episode: string; title_id: string }>(
        `SELECT t.status AS title_status, t.tier_required, t.name AS title, e.name AS episode, t.id AS title_id
           FROM episodes e JOIN titles t ON t.id = e.title_id WHERE e.id = $1`,
        [b.episode_id], c,
      );
      if (!ep || ep.title_status !== "published") throw notFound("Episode");
      if (ep.tier_required > sub.tier) throw new ApiError(403, "plan_tier", "This title needs the Premium plan");
      const rends = await q<{ id: string; profile: string; width: number; height: number; duration_s: number }>(
        `SELECT r.id, r.profile, r.width, r.height, a.duration_s::float AS duration_s
           FROM renditions r JOIN assets a ON a.id = r.asset_id
          WHERE a.id = (SELECT id FROM assets WHERE episode_id = $1 AND status = 'ready' ORDER BY created_at DESC LIMIT 1)
          ORDER BY r.height DESC`,
        [b.episode_id], c,
      );
      if (!rends.length) throw new ApiError(409, "not_ready", "This video is still processing");
      const rend = rends.find((r) => r.profile === b.profile) ?? rends[0];

      await expireStale(c, user.id);
      // One stream per device: starting again on the same device replaces its old session.
      await c.query(
        "UPDATE playback_sessions SET status = 'ended', ended_at = now(), ended_reason = 'replaced' WHERE user_id = $1 AND device_id = $2 AND status = 'active'",
        [user.id, b.device_id],
      );
      const active = await q<{ device: string }>(
        "SELECT d.name AS device FROM playback_sessions s JOIN devices d ON d.id = s.device_id WHERE s.user_id = $1 AND s.status = 'active'",
        [user.id], c,
      );
      if (active.length >= sub.max_screens)
        throw new ApiError(409, "screen_limit", `Your ${sub.plan_name} plan allows ${sub.max_screens} screen${sub.max_screens > 1 ? "s" : ""} at once. Stop playback on ${active.map((a) => a.device).join(", ")} first.`, { active: active.map((a) => a.device) });

      const jti = crypto.randomUUID();
      const exp = Date.now() + TOKEN_TTL_S * 1000;
      const s = await q1<{ id: string }>(
        `INSERT INTO playback_sessions (user_id, device_id, episode_id, rendition_id, jti, token_expires_at)
         VALUES ($1, $2, $3, $4, $5, to_timestamp($6 / 1000.0)) RETURNING id`,
        [user.id, b.device_id, b.episode_id, rend.id, jti, exp], c,
      );
      const progress = await q1<{ position_s: number; completed: boolean }>(
        "SELECT position_s::float AS position_s, completed FROM watch_progress WHERE user_id = $1 AND episode_id = $2", [user.id, b.episode_id], c,
      );
      const token = issueToken({ sid: s!.id, uid: user.id, rid: rend.id, jti, exp });
      return {
        session_id: s!.id,
        token,
        stream_url: `/api/stream?t=${token}`,
        expires_at: new Date(exp).toISOString(),
        rendition: { profile: rend.profile, width: rend.width, height: rend.height },
        profiles: rends.map((r) => r.profile),
        duration_s: rend.duration_s,
        resume_s: progress && !progress.completed ? progress.position_s : 0,
        screens: { used: active.length + 1, max: sub.max_screens },
        title: ep.title, episode: ep.episode, title_id: ep.title_id,
      };
    });
  } catch (e) {
    if (e instanceof ApiError && DENIALS.has(e.code)) await recordDenial(user.id, b.episode_id, e.code);
    throw e;
  }
}

type SessionRow = { id: string; user_id: string; episode_id: string; rendition_id: string; jti: string; status: string; stale: boolean; token_expires_at: string; live: boolean; tier_ok: boolean; published: boolean };

async function loadSession(db: Db, sessionId: string) {
  return q1<SessionRow>(
    `SELECT ps.id, ps.user_id, ps.episode_id, ps.rendition_id, ps.jti, ps.status, ps.token_expires_at,
            ps.last_heartbeat < now() - make_interval(secs => $2) AS stale,
            s.id IS NOT NULL AS live,
            coalesce(p.tier >= t.tier_required, false) AS tier_ok,
            t.status = 'published' AS published
       FROM playback_sessions ps
       JOIN episodes e ON e.id = ps.episode_id JOIN titles t ON t.id = e.title_id
       LEFT JOIN subscriptions s ON s.user_id = ps.user_id AND ${LIVE_SQL}
       LEFT JOIN plans p ON p.id = s.plan_id
      WHERE ps.id = $1`,
    [sessionId, HEARTBEAT_GRACE_S], db,
  );
}

/** The checks every stream request and heartbeat repeats: the session is still open and the plan still covers it. */
export async function assertPlayable(db: Db, s: SessionRow | null, userId: string, jti?: string) {
  if (!s || s.user_id !== userId) throw notFound("Playback session");
  if (jti && s.jti !== jti) throw new ApiError(403, "token_replay", "This playback link is no longer valid");
  if (s.status !== "active") throw new ApiError(403, "session_ended", "This playback session has ended. Press play to start again.");
  if (s.stale) {
    await expireStale(db, userId);
    throw new ApiError(403, "session_ended", "This playback session timed out. Press play to start again.");
  }
  if (!s.live || !s.tier_ok || !s.published) {
    const reason = !s.live ? "subscription inactive" : !s.tier_ok ? "plan no longer covers title" : "title unpublished";
    await db.query("UPDATE playback_sessions SET status = 'revoked', ended_at = now(), ended_reason = $2 WHERE id = $1 AND status = 'active'", [s.id, reason]);
    throw new ApiError(403, "subscription_inactive", "Your plan no longer covers this title");
  }
}

export async function checkStream(sessionId: string, userId: string, jti: string) {
  const s = await loadSession(pool, sessionId);
  try {
    await assertPlayable(pool, s, userId, jti);
  } catch (e) {
    if (e instanceof ApiError && e.code !== "not_found") await recordDenial(userId, s?.episode_id ?? null, e.code === "session_ended" || e.code === "token_replay" ? "token_replay" : e.code);
    throw e;
  }
  return q1<{ object_key: string }>("SELECT object_key FROM renditions WHERE id = $1", [s!.rendition_id]);
}

const HeartbeatInput = z.object({
  position_s: z.number().min(0).max(36000).optional(),
  client_seq: z.number().int().min(0).optional(),
});

export async function heartbeat(user: User, sessionId: string, input: unknown) {
  const b = HeartbeatInput.parse(input);
  const s = await loadSession(pool, sessionId);
  try {
    await assertPlayable(pool, s, user.id);
  } catch (e) {
    if (e instanceof ApiError && e.code !== "not_found") await recordDenial(user.id, s?.episode_id ?? null, e.code);
    throw e;
  }
  const row = await q1<{ token_expires_at: string; renew: boolean }>(
    `UPDATE playback_sessions SET last_heartbeat = now() WHERE id = $1
     RETURNING token_expires_at, token_expires_at < now() + interval '2 minutes' AS renew`,
    [sessionId],
  );
  let token: string | undefined;
  if (row!.renew) {
    const exp = Date.now() + TOKEN_TTL_S * 1000;
    await pool.query("UPDATE playback_sessions SET token_expires_at = to_timestamp($2 / 1000.0) WHERE id = $1", [sessionId, exp]);
    token = issueToken({ sid: sessionId, uid: user.id, rid: s!.rendition_id, jti: s!.jti, exp });
  }
  const progress = b.position_s !== undefined && b.client_seq !== undefined
    ? await saveProgress(user, { session_id: sessionId, position_s: b.position_s, client_seq: b.client_seq })
    : null;
  return { ok: true, token, stream_url: token ? `/api/stream?t=${token}` : undefined, progress };
}

export async function stop(user: User, sessionId: string) {
  const r = await q1(
    "UPDATE playback_sessions SET status = 'ended', ended_at = now(), ended_reason = 'stopped' WHERE id = $1 AND user_id = $2 AND status = 'active' RETURNING id",
    [sessionId, user.id],
  );
  if (!r) {
    const exists = await q1("SELECT status FROM playback_sessions WHERE id = $1 AND user_id = $2", [sessionId, user.id]);
    if (!exists) throw notFound("Playback session");
  }
  return { ok: true };
}

const ProgressInput = z.object({
  session_id: z.string().min(1),
  position_s: z.number().min(0).max(36000),
  client_seq: z.number().int().min(0),
});

/**
 * Progress from any device. client_seq is the client's clock in ms, so updates that arrive late or twice
 * (an old tab, a retried request) can't move progress backwards.
 */
export async function saveProgress(user: User, input: unknown) {
  const b = ProgressInput.parse(input);
  const s = await q1<{ episode_id: string; device_id: string; duration_s: number }>(
    `SELECT ps.episode_id, ps.device_id, a.duration_s::float AS duration_s
       FROM playback_sessions ps JOIN renditions r ON r.id = ps.rendition_id JOIN assets a ON a.id = r.asset_id
      WHERE ps.id = $1 AND ps.user_id = $2`,
    [b.session_id, user.id],
  );
  if (!s) throw notFound("Playback session");
  const position = Math.min(b.position_s, s.duration_s);
  const row = await q1(
    `INSERT INTO watch_progress (user_id, episode_id, position_s, duration_s, completed, client_seq, device_id, updated_at)
     VALUES ($1, $2, $3, $4, $3 >= $4 * 0.95, $5, $6, now())
     ON CONFLICT (user_id, episode_id) DO UPDATE SET
       position_s = EXCLUDED.position_s, duration_s = EXCLUDED.duration_s,
       completed = watch_progress.completed OR EXCLUDED.completed,
       client_seq = EXCLUDED.client_seq, device_id = EXCLUDED.device_id, updated_at = now()
     WHERE watch_progress.client_seq < EXCLUDED.client_seq
     RETURNING position_s::float AS position_s, completed, client_seq`,
    [user.id, s.episode_id, position, s.duration_s, b.client_seq, s.device_id],
  );
  if (row) return { applied: true, ...row };
  const cur = await q1("SELECT position_s::float AS position_s, completed, client_seq FROM watch_progress WHERE user_id = $1 AND episode_id = $2", [user.id, s.episode_id]);
  return { applied: false, ...cur };
}

export async function revokeAll(db: Db, userId: string, reason: string) {
  const r = await db.query(
    "UPDATE playback_sessions SET status = 'revoked', ended_at = now(), ended_reason = $2 WHERE user_id = $1 AND status = 'active'",
    [userId, reason],
  );
  return r.rowCount ?? 0;
}
