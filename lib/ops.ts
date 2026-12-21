import { z } from "zod";
import { audit, pool, q, q1, tx } from "./db";
import { notFound, SLOW_MS } from "./http";
import { LIVE_SQL } from "./entitlements";
import { revokeAll } from "./playback";
import { getSettings, setSetting, type Settings } from "./settings";
import type { User } from "./auth";

export async function analytics() {
  const [plays, completion, denials, jobs, top, subs, revenue, live] = await Promise.all([
    q(`SELECT to_char(d, 'YYYY-MM-DD') AS day, count(s.id)::int AS plays
         FROM generate_series(date_trunc('day', now()) - interval '6 days', date_trunc('day', now()), interval '1 day') d
         LEFT JOIN playback_sessions s ON date_trunc('day', s.started_at) = d GROUP BY d ORDER BY d`),
    q1(`SELECT count(*)::int AS started, count(*) FILTER (WHERE completed)::int AS completed FROM watch_progress WHERE updated_at > now() - interval '30 days'`),
    q(`SELECT reason, count(*)::int AS n FROM playback_denials WHERE at > now() - interval '7 days' GROUP BY reason ORDER BY n DESC`),
    q1(`SELECT count(*)::int AS total, count(*) FILTER (WHERE state = 'dead')::int AS dead, count(*) FILTER (WHERE attempts > 1)::int AS retried,
               round(avg(attempts), 2)::float AS avg_attempts FROM jobs WHERE created_at > now() - interval '30 days'`),
    q(`SELECT t.id, t.name, t.color, count(*)::int AS plays FROM playback_sessions s JOIN episodes e ON e.id = s.episode_id JOIN titles t ON t.id = e.title_id
        WHERE s.started_at > now() - interval '7 days' GROUP BY t.id ORDER BY plays DESC, t.name LIMIT 6`),
    q(`SELECT p.name AS plan, count(s.id)::int AS n FROM plans p LEFT JOIN subscriptions s ON s.plan_id = p.id AND ${LIVE_SQL} GROUP BY p.name, p.tier ORDER BY p.tier`),
    q1(`SELECT coalesce(sum(amount_cents) FILTER (WHERE kind = 'charge' AND status IN ('succeeded', 'refunded')), 0)::int
               - coalesce(sum(amount_cents) FILTER (WHERE kind = 'refund'), 0)::int AS net_cents
          FROM payments WHERE created_at > now() - interval '30 days'`),
    q1(`SELECT count(*)::int AS n FROM playback_sessions WHERE status = 'active' AND last_heartbeat > now() - interval '2 minutes'`),
  ]);
  const c = completion as { started: number; completed: number };
  const j = jobs as { total: number; dead: number; retried: number; avg_attempts: number | null };
  return {
    plays_by_day: plays,
    plays_7d: plays.reduce((s, p) => s + p.plays, 0),
    completion_rate: c.started ? Math.round((c.completed / c.started) * 1000) / 10 : 0,
    denials_7d: denials,
    jobs_30d: { ...j, failure_rate: j.total ? Math.round((j.dead / j.total) * 1000) / 10 : 0 },
    top_titles: top,
    subscribers: subs,
    net_revenue_30d_cents: (revenue as { net_cents: number }).net_cents,
    live_streams: (live as { n: number }).n,
  };
}

type Check = { id: string; name: string; status: "ok" | "warn" | "critical"; detail: string; rows?: unknown[] };

/** Runbook checks for the incident page. Each one names what to look at and what to do. */
export async function incidents() {
  const s = await getSettings();
  const [dead, stuck, orphaned, mismatch, slow, failedUploads, stalePay, mailFail] = await Promise.all([
    q(`SELECT j.id, j.kind, j.profile, j.last_error, t.name AS title FROM jobs j JOIN assets a ON a.id = j.asset_id
         JOIN episodes e ON e.id = a.episode_id JOIN titles t ON t.id = e.title_id WHERE j.state = 'dead' ORDER BY j.updated_at DESC LIMIT 10`),
    q(`SELECT id, kind, state, attempts FROM jobs
        WHERE (state = 'running' AND locked_until < now()) OR (state = 'queued' AND run_after < now() - interval '10 minutes') LIMIT 10`),
    q(`SELECT s.id, u.name AS user, s.last_heartbeat FROM playback_sessions s JOIN users u ON u.id = s.user_id
        WHERE s.status = 'active' AND s.last_heartbeat < now() - interval '2 minutes' LIMIT 10`),
    q(`SELECT ps.id, u.name AS user, t.name AS title FROM playback_sessions ps JOIN users u ON u.id = ps.user_id
         JOIN episodes e ON e.id = ps.episode_id JOIN titles t ON t.id = e.title_id
         LEFT JOIN subscriptions s ON s.user_id = ps.user_id AND ${LIVE_SQL} LEFT JOIN plans p ON p.id = s.plan_id
        WHERE ps.status = 'active' AND (s.id IS NULL OR p.tier < t.tier_required) LIMIT 10`),
    q(`SELECT path, count(*)::int AS n, max(ms)::int AS worst_ms FROM request_log WHERE at > now() - interval '1 hour' GROUP BY path ORDER BY n DESC LIMIT 5`),
    q(`SELECT filename, reason, at FROM failed_uploads WHERE at > now() - interval '24 hours' ORDER BY at DESC LIMIT 5`),
    q(`SELECT id, amount_cents, created_at FROM payments WHERE status = 'pending' AND created_at < now() - interval '15 minutes'`),
    q(`SELECT kind, last_error FROM notifications WHERE status = 'failed' ORDER BY created_at DESC LIMIT 5`),
  ]);
  const checks: Check[] = [
    { id: "transcoding", name: "Failed transcoding", status: dead.length ? "critical" : stuck.length ? "warn" : "ok",
      detail: dead.length ? `${dead.length} job(s) ran out of retries. Fix the cause, then retry them from Media ops.` : stuck.length ? `${stuck.length} job(s) look stuck. Run due jobs to pick them up.` : "All media jobs are moving.",
      rows: [...dead, ...stuck] },
    { id: "playback", name: "Playback interruptions", status: orphaned.length ? "warn" : "ok",
      detail: orphaned.length ? `${orphaned.length} session(s) stopped sending heartbeats. Run the sweep to free their screens.` : "No sessions stuck open.", rows: orphaned },
    { id: "entitlements", name: "Entitlement mismatch", status: mismatch.length ? "critical" : "ok",
      detail: mismatch.length ? `${mismatch.length} open session(s) belong to users whose plan no longer covers the title. Run the sweep or revoke them.` : "Every open session is covered by a live plan.", rows: mismatch },
    { id: "latency", name: "CDN / API latency", status: s.cdn_latency_ms >= 1000 || slow.length ? "warn" : "ok",
      detail: s.cdn_latency_ms ? `The edge is adding ${s.cdn_latency_ms} ms to each stream request.` : slow.length ? `Requests over ${SLOW_MS} ms in the last hour, by path.` : "No slow requests in the last hour.", rows: slow },
    { id: "storage", name: "Media storage", status: s.storage_outage ? "critical" : failedUploads.length > 3 ? "warn" : "ok",
      detail: s.storage_outage ? "Storage is down: streams return 503 and uploads are refused. Playback resumes on its own when it is back." : `${failedUploads.length} rejected upload(s) in the last 24 hours.`, rows: failedUploads },
    { id: "billing", name: "Payments and email", status: stalePay.length || mailFail.length ? "warn" : "ok",
      detail: stalePay.length ? `${stalePay.length} payment(s) never got a provider callback. The sweep marks them failed.` : mailFail.length ? `${mailFail.length} email(s) failed after three tries.` : "Payments and emails are flowing.", rows: [...stalePay, ...mailFail] },
  ];
  return { settings: s, checks };
}

const SettingInput = z.discriminatedUnion("key", [
  z.object({ key: z.literal("storage_outage"), value: z.boolean() }),
  z.object({ key: z.literal("transcoder_outage"), value: z.boolean() }),
  z.object({ key: z.literal("email_outage"), value: z.boolean() }),
  z.object({ key: z.literal("cdn_latency_ms"), value: z.number().int().min(0).max(5000) }),
]);

export async function changeSetting(user: User, input: unknown) {
  const b = SettingInput.parse(input);
  await setSetting(b.key, b.value as Settings[typeof b.key]);
  await audit(pool, "setting", b.key, "changed", user.id, { value: b.value });
  return getSettings();
}

/** Kill switch: closes every open playback session of one user right away. */
export async function revokeUser(admin: User, userId: string, input: unknown) {
  const { reason } = z.object({ reason: z.string().trim().min(3).max(200) }).parse(input);
  return tx(async (c) => {
    const u = await q1("SELECT 1 FROM users WHERE id = $1", [userId], c);
    if (!u) throw notFound("User");
    const n = await revokeAll(c, userId, `revoked by admin: ${reason}`);
    await audit(c, "user", userId, "sessions_revoked", admin.id, { reason, sessions: n });
    return { revoked_sessions: n };
  });
}

export async function auditLog(limit = 60) {
  return q("SELECT a.*, u.name AS actor_name FROM audit_log a LEFT JOIN users u ON u.id = a.actor ORDER BY a.id DESC LIMIT $1", [limit]);
}
