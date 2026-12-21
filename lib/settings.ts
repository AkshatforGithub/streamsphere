import { q, q1, type Db, pool } from "./db";

export type Settings = { storage_outage: boolean; transcoder_outage: boolean; email_outage: boolean; cdn_latency_ms: number };
const DEFAULTS: Settings = { storage_outage: false, transcoder_outage: false, email_outage: false, cdn_latency_ms: 0 };

export async function getSettings(db: Db = pool): Promise<Settings> {
  const rows = await q<{ key: string; value: unknown }>("SELECT key, value FROM settings", [], db);
  return { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) } as Settings;
}

export async function getSetting<K extends keyof Settings>(key: K, db: Db = pool): Promise<Settings[K]> {
  const r = await q1<{ value: Settings[K] }>("SELECT value FROM settings WHERE key = $1", [key], db);
  return r?.value ?? DEFAULTS[key];
}

export async function setSetting<K extends keyof Settings>(key: K, value: Settings[K], db: Db = pool) {
  await db.query(
    "INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()",
    [key, JSON.stringify(value)],
  );
}
