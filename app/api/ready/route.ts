import { pool } from "@/lib/db";
import { getSettings } from "@/lib/settings";

/** Readiness: the database answers and media storage is up. */
export async function GET() {
  const started = Date.now();
  try {
    await pool.query("SELECT 1");
    const s = await getSettings();
    const ok = !s.storage_outage;
    return Response.json({ status: ok ? "ready" : "degraded", database: "ok", storage: ok ? "ok" : "down", ms: Date.now() - started }, { status: ok ? 200 : 503 });
  } catch {
    return Response.json({ status: "unavailable", database: "down", ms: Date.now() - started }, { status: 503 });
  }
}
