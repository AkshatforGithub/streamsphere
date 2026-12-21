import { createHash } from "node:crypto";
import { audit, pool, q, q1, tx } from "./db";
import { ApiError, badRequest, notFound } from "./http";
import { enqueue } from "./jobs";
import { MAX_UPLOAD_BYTES, putObject } from "./storage";
import type { User } from "./auth";

async function reject(episodeId: string, user: User, filename: string | null, status: number, code: string, message: string): Promise<never> {
  await pool.query("INSERT INTO failed_uploads (episode_id, user_id, filename, reason) VALUES ($1, $2, $3, $4)", [episodeId, user.id, filename, message]);
  throw new ApiError(status, code, message);
}

/**
 * Takes a multipart MP4 upload for an episode. Checks type, magic bytes and size; a byte-identical
 * re-upload returns the existing asset. Stores the file and queues the probe job in one transaction.
 */
export async function uploadAsset(user: User, episodeId: string, form: FormData) {
  const ep = await q1("SELECT id FROM episodes WHERE id = $1", [episodeId]);
  if (!ep) throw notFound("Episode");
  const file = form.get("file");
  if (!(file instanceof File)) throw badRequest("Attach the video as the 'file' field");
  const name = file.name.slice(0, 200) || "upload.mp4";
  if (file.size === 0) return reject(episodeId, user, name, 400, "empty_file", "The file is empty");
  if (file.size > MAX_UPLOAD_BYTES) return reject(episodeId, user, name, 413, "file_too_large", `Files over ${MAX_UPLOAD_BYTES / 1024 / 1024} MB are not accepted here`);
  if (file.type && file.type !== "video/mp4") return reject(episodeId, user, name, 415, "unsupported_media", "Only MP4 video is accepted");
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.toString("latin1", 4, 8) !== "ftyp") return reject(episodeId, user, name, 415, "unsupported_media", "The file is not a valid MP4 (missing ftyp header)");
  const sha256 = createHash("sha256").update(bytes).digest("hex");

  const existing = await q1("SELECT id, status FROM assets WHERE episode_id = $1 AND sha256 = $2", [episodeId, sha256]);
  if (existing) return { asset: existing, duplicate: true };

  return tx(async (c) => {
    const id = crypto.randomUUID();
    const key = `uploads/${id}.mp4`;
    await putObject(key, "video/mp4", bytes, c);
    const asset = await q1(
      `INSERT INTO assets (id, episode_id, object_key, filename, mime, size_bytes, sha256, created_by)
       VALUES ($1, $2, $3, $4, 'video/mp4', $5, $6, $7) RETURNING id, status, filename, size_bytes`,
      [id, episodeId, key, name, bytes.length, sha256, user.id], c,
    );
    await enqueue(c, id, "probe");
    await audit(c, "asset", id, "uploaded", user.id, { episode: episodeId, bytes: bytes.length });
    return { asset, duplicate: false };
  });
}

export async function listAssets(status?: string) {
  return q(
    `SELECT a.id, a.filename, a.status, a.size_bytes, a.duration_s::float AS duration_s, a.width, a.height, a.error, a.created_at,
            e.id AS episode_id, e.name AS episode, t.id AS title_id, t.name AS title,
            coalesce((SELECT array_agg(r.profile ORDER BY r.height DESC) FROM renditions r WHERE r.asset_id = a.id), '{}') AS renditions,
            (SELECT count(*)::int FROM jobs j WHERE j.asset_id = a.id AND j.state = 'dead') AS dead_jobs
       FROM assets a JOIN episodes e ON e.id = a.episode_id JOIN titles t ON t.id = e.title_id
      WHERE ($1::text IS NULL OR a.status = $1)
      ORDER BY (a.status = 'ready'), a.updated_at DESC LIMIT 60`,
    [status ?? null],
  );
}

export async function getAsset(id: string) {
  const a = await q1(
    `SELECT a.*, a.duration_s::float AS duration_s, e.name AS episode, t.name AS title, t.id AS title_id
       FROM assets a JOIN episodes e ON e.id = a.episode_id JOIN titles t ON t.id = e.title_id WHERE a.id = $1`,
    [id],
  );
  if (!a) throw notFound("Asset");
  const [renditions, jobs, thumbnails] = await Promise.all([
    q("SELECT id, profile, width, height, bitrate_kbps FROM renditions WHERE asset_id = $1 ORDER BY height DESC", [id]),
    q("SELECT id, kind, profile, state, attempts, max_attempts, last_error, updated_at FROM jobs WHERE asset_id = $1 ORDER BY created_at, profile", [id]),
    q("SELECT id, at_s FROM thumbnails WHERE asset_id = $1 ORDER BY at_s", [id]),
  ]);
  return { ...a, renditions, jobs, thumbnails };
}

export async function recentFailedUploads() {
  return q("SELECT f.*, u.name AS user_name FROM failed_uploads f LEFT JOIN users u ON u.id = f.user_id ORDER BY f.at DESC LIMIT 20");
}
