import fs from "node:fs/promises";
import path from "node:path";
import { q1, type Db, pool } from "./db";
import { ApiError } from "./http";
import { getSetting } from "./settings";

/** Sandbox object storage: uploads live in the objects table, the bundled clips in media/. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

export const storageDown = () => new ApiError(503, "storage_unavailable", "Media storage is unavailable right now. Try again shortly.");

export async function putObject(key: string, mime: string, bytes: Buffer, db: Db = pool) {
  if (await getSetting("storage_outage", db)) throw storageDown();
  await db.query("INSERT INTO objects (key, mime, size_bytes, bytes) VALUES ($1, $2, $3, $4)", [key, mime, bytes.length, bytes]);
}

export async function getObject(key: string, db: Db = pool): Promise<{ mime: string; bytes: Buffer }> {
  if (await getSetting("storage_outage", db)) throw storageDown();
  const o = await q1<{ mime: string; bytes: Buffer | null }>("SELECT mime, bytes FROM objects WHERE key = $1", [key], db);
  if (!o) throw new ApiError(404, "not_found", "Media object not found");
  if (o.bytes) return { mime: o.mime, bytes: o.bytes };
  if (!key.startsWith("bundled/")) throw new ApiError(404, "not_found", "Media object has no content");
  const file = path.join(process.cwd(), "media", path.basename(key));
  return { mime: o.mime, bytes: await fs.readFile(file) };
}
