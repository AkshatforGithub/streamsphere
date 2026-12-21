import { audit, pool, q, q1, tx, type Db } from "./db";
import { conflict, log, notFound } from "./http";
import { probeMp4, ProbeError } from "./media/mp4";
import { thumbnailSvg } from "./media/thumbnail";
import { notifyRole } from "./notify";
import { getSetting } from "./settings";
import { getObject } from "./storage";
import type { User } from "./auth";

export type Job = {
  id: string; asset_id: string; kind: "probe" | "transcode" | "thumbnail"; profile: string | null;
  state: string; attempts: number; max_attempts: number; last_error: string | null;
};

export const PROFILES = [
  { profile: "720p", width: 1280, height: 720, kbps: 2800 },
  { profile: "480p", width: 854, height: 480, kbps: 1400 },
  { profile: "360p", width: 640, height: 360, kbps: 800 },
] as const;

/** A failure that retrying cannot fix (a corrupt file): the job goes straight to dead. */
class PermanentError extends Error {}

const LEASE_S = 60;

/** Enqueue is idempotent: the key names the asset, the step and the profile, so a repeat is a no-op. */
export async function enqueue(db: Db, assetId: string, kind: Job["kind"], profile: string | null = null) {
  const key = [assetId, kind, profile].filter(Boolean).join(":");
  const row = await q1<{ id: string }>(
    `INSERT INTO jobs (asset_id, kind, profile, idempotency_key) VALUES ($1, $2, $3, $4)
     ON CONFLICT (idempotency_key) DO NOTHING RETURNING id`,
    [assetId, kind, profile, key], db,
  );
  return { key, created: !!row };
}

/** Claims due jobs, plus running jobs whose lease ran out (their worker died). */
async function claim(limit: number, assetId?: string) {
  return q<Job>(
    `UPDATE jobs SET state = 'running', attempts = attempts + 1, locked_until = now() + interval '${LEASE_S} seconds', updated_at = now()
      WHERE id IN (
        SELECT id FROM jobs
         WHERE ((state = 'queued' AND run_after <= now()) OR (state = 'running' AND locked_until < now()))
           AND ($2::text IS NULL OR asset_id = $2)
         ORDER BY run_after LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING id, asset_id, kind, profile, state, attempts, max_attempts, last_error`,
    [limit, assetId ?? null],
  );
}

async function work(job: Job, db: Db) {
  const asset = await q1<{ object_key: string; filename: string; duration_s: string | null; height: number | null; title: string; color: string; ink: string }>(
    `SELECT a.object_key, a.filename, a.duration_s, a.height, t.name AS title, t.color, t.ink
       FROM assets a JOIN episodes e ON e.id = a.episode_id JOIN titles t ON t.id = e.title_id WHERE a.id = $1`,
    [job.asset_id], db,
  );
  if (!asset) throw new PermanentError("Asset no longer exists");

  if (job.kind === "probe") {
    const { bytes } = await getObject(asset.object_key, db);
    let p;
    try { p = probeMp4(bytes); } catch (e) { throw e instanceof ProbeError ? new PermanentError(e.message) : e; }
    await db.query("UPDATE assets SET duration_s = $2, width = $3, height = $4, status = 'processing', updated_at = now() WHERE id = $1",
      [job.asset_id, p.duration_s, p.width, p.height]);
    for (const pr of PROFILES.filter((x) => x.height <= Math.max(p.height, 360))) await enqueue(db, job.asset_id, "transcode", pr.profile);
    await enqueue(db, job.asset_id, "thumbnail");
    return;
  }

  if (job.kind === "transcode") {
    if (await getSetting("transcoder_outage", db)) throw new Error("Transcoder unavailable (connection refused)");
    if (asset.filename.includes("fail-transcode")) throw new Error("Transcoder rejected the stream: unsupported profile");
    const pr = PROFILES.find((x) => x.profile === job.profile);
    if (!pr) throw new PermanentError(`Unknown profile ${job.profile}`);
    // Sandbox transcoder: the rendition points at the source object. The upsert keeps a re-run from adding a second row.
    await db.query(
      `INSERT INTO renditions (asset_id, profile, width, height, bitrate_kbps, object_key) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (asset_id, profile) DO UPDATE SET object_key = EXCLUDED.object_key, bitrate_kbps = EXCLUDED.bitrate_kbps`,
      [job.asset_id, pr.profile, pr.width, pr.height, pr.kbps, asset.object_key],
    );
    return;
  }

  const dur = Number(asset.duration_s ?? 0);
  for (const f of [0, 0.25, 0.5, 0.75]) {
    const at = Math.floor(dur * f);
    await db.query("INSERT INTO thumbnails (asset_id, at_s, svg) VALUES ($1, $2, $3) ON CONFLICT (asset_id, at_s) DO NOTHING",
      [job.asset_id, at, thumbnailSvg(asset.title, asset.color, asset.ink, at, dur)]);
  }
}

/** After each job: the asset is ready once nothing is left to run and it has a rendition; failed if any job died. */
async function settleAsset(db: Db, assetId: string) {
  await db.query(
    `UPDATE assets a SET
        status = CASE
          WHEN EXISTS (SELECT 1 FROM jobs j WHERE j.asset_id = a.id AND j.state = 'dead') THEN 'failed'
          WHEN NOT EXISTS (SELECT 1 FROM jobs j WHERE j.asset_id = a.id AND j.state <> 'done')
           AND EXISTS (SELECT 1 FROM renditions r WHERE r.asset_id = a.id) THEN 'ready'
          ELSE 'processing' END,
        error = (SELECT j.kind || coalesce(' ' || j.profile, '') || ': ' || j.last_error FROM jobs j WHERE j.asset_id = a.id AND j.state = 'dead' LIMIT 1),
        updated_at = now()
      WHERE a.id = $1`,
    [assetId],
  );
}

async function runOne(job: Job) {
  try {
    await tx(async (c) => {
      await work(job, c);
      // Fencing: only the worker holding this attempt may finish it.
      const done = await c.query(
        "UPDATE jobs SET state = 'done', locked_until = NULL, finished_at = now(), updated_at = now() WHERE id = $1 AND state = 'running' AND attempts = $2",
        [job.id, job.attempts],
      );
      if (!done.rowCount) throw new Error("Lost the job lease");
      await settleAsset(c, job.asset_id);
    });
    log("info", "job done", { job: job.id, kind: job.kind, profile: job.profile, attempt: job.attempts });
    return "done" as const;
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    const dead = e instanceof PermanentError || job.attempts >= job.max_attempts;
    await tx(async (c) => {
      const r = await c.query(
        `UPDATE jobs SET state = $3, last_error = $4, locked_until = NULL, updated_at = now(),
                run_after = now() + make_interval(secs => power(2, attempts)), finished_at = CASE WHEN $3 = 'dead' THEN now() END
          WHERE id = $1 AND state = 'running' AND attempts = $2`,
        [job.id, job.attempts, dead ? "dead" : "queued", msg],
      );
      if (!r.rowCount) return;
      await settleAsset(c, job.asset_id);
      if (dead) await notifyRole(c, "ops", "job_dead", `Media job failed: ${job.kind}${job.profile ? " " + job.profile : ""}`, `Job ${job.id} stopped after ${job.attempts} attempt(s): ${msg}`);
    });
    log(dead ? "error" : "warn", dead ? "job dead" : "job failed, will retry", { job: job.id, kind: job.kind, attempt: job.attempts, err: msg });
    return dead ? ("dead" as const) : ("retry" as const);
  }
}

/** Runs due jobs until none are left (or the cap is hit). Safe to call from several places at once. */
export async function runDue(opts: { assetId?: string; max?: number } = {}) {
  const out = { done: 0, retry: 0, dead: 0 };
  const max = opts.max ?? 25;
  let ran = 0;
  while (ran < max) {
    const batch = await claim(Math.min(5, max - ran), opts.assetId);
    if (!batch.length) break;
    for (const j of batch) { out[await runOne(j)]++; ran++; }
  }
  return out;
}

export async function retryDead(user: User, jobId: string) {
  return tx(async (c) => {
    const j = await q1<{ state: string; asset_id: string }>("SELECT state, asset_id FROM jobs WHERE id = $1 FOR UPDATE", [jobId], c);
    if (!j) throw notFound("Job");
    if (j.state !== "dead") throw conflict("Only a dead job can be retried", "job_not_dead");
    await c.query("UPDATE jobs SET state = 'queued', attempts = 0, run_after = now(), finished_at = NULL, updated_at = now() WHERE id = $1", [jobId]);
    await c.query("UPDATE assets SET status = 'processing', error = NULL, updated_at = now() WHERE id = $1", [j.asset_id]);
    await audit(c, "job", jobId, "retried", user.id);
    return { id: jobId, asset_id: j.asset_id, state: "queued" };
  });
}

export async function listJobs(state?: string) {
  return q(
    `SELECT j.id, j.asset_id, j.kind, j.profile, j.state, j.attempts, j.max_attempts, j.last_error, j.updated_at,
            t.name AS title, e.name AS episode
       FROM jobs j JOIN assets a ON a.id = j.asset_id JOIN episodes e ON e.id = a.episode_id JOIN titles t ON t.id = e.title_id
      WHERE ($1::text IS NULL OR j.state = $1) ORDER BY j.updated_at DESC LIMIT 100`,
    [state ?? null], pool,
  );
}
