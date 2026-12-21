import { q1, type Db, pool } from "./db";

export type LiveSub = { id: string; plan_id: string; plan_name: string; tier: number; max_screens: number; current_period_end: string };

/** A subscription grants access only while it is active and its paid period has not ended. */
export const LIVE_SQL = "s.status = 'active' AND s.current_period_end > now()";

export async function liveSub(userId: string, db: Db = pool, lock = false): Promise<LiveSub | null> {
  return q1<LiveSub>(
    `SELECT s.id, s.plan_id, p.name AS plan_name, p.tier, p.max_screens, s.current_period_end
       FROM subscriptions s JOIN plans p ON p.id = s.plan_id
      WHERE s.user_id = $1 AND ${LIVE_SQL}
      ${lock ? "FOR UPDATE OF s" : ""}`,
    [userId], db,
  );
}

export async function userTier(userId: string | null, db: Db = pool) {
  if (!userId) return 0;
  return (await liveSub(userId, db))?.tier ?? 0;
}
