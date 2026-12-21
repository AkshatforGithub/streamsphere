import { q } from "./db";
import { userTier } from "./entitlements";
import type { User } from "./auth";

export type Seen = { title_id: string; genre: string; tags: string[]; watched: number; finished: boolean };
export type Candidate = { id: string; name: string; genre: string; tags: string[]; plays_7d: number };
export type Ranked = Candidate & { score: number; reason: string };

/**
 * Content-based ranking from watch history. Each watched title adds its genre and tags with a weight
 * equal to how much of it was watched (a finished title counts 1). A candidate scores
 *   2 × genre weight + Σ tag weights + 0.3 × ln(1 + plays in the last 7 days).
 * Titles already started are left out (they sit in Continue watching). With no history the ranking
 * falls back to the most played titles of the week.
 */
export function rank(seen: Seen[], candidates: Candidate[], limit = 10): { strategy: "personal" | "popular"; items: Ranked[] } {
  const started = new Set(seen.map((s) => s.title_id));
  const pool = candidates.filter((c) => !started.has(c.id));
  const pop = (c: Candidate) => 0.3 * Math.log1p(c.plays_7d);
  if (!seen.length) {
    const items = pool
      .map((c) => ({ ...c, score: pop(c), reason: c.plays_7d ? `Popular this week (${c.plays_7d} plays)` : "New on StreamSphere" }))
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return { strategy: "popular", items: items.slice(0, limit) };
  }
  const genre = new Map<string, number>();
  const tags = new Map<string, number>();
  for (const s of seen) {
    const w = s.finished ? 1 : Math.max(0.1, Math.min(1, s.watched));
    genre.set(s.genre, (genre.get(s.genre) ?? 0) + w);
    for (const t of s.tags) tags.set(t, (tags.get(t) ?? 0) + w);
  }
  const items = pool
    .map((c) => {
      const g = 2 * (genre.get(c.genre) ?? 0);
      const shared = c.tags.filter((t) => tags.has(t));
      const t = shared.reduce((sum, x) => sum + tags.get(x)!, 0);
      const reason = g > 0 ? `More ${c.genre}` : shared.length ? `Because you like ${shared.slice(0, 2).join(" and ")}` : "Popular this week";
      return { ...c, score: Math.round((g + t + pop(c)) * 1000) / 1000, reason };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return { strategy: "personal", items: items.slice(0, limit) };
}

async function loadSeen(userId: string) {
  return q<Seen>(
    `SELECT t.id AS title_id, t.genre, t.tags,
            avg(wp.position_s / wp.duration_s)::float AS watched, bool_and(wp.completed) AS finished
       FROM watch_progress wp JOIN episodes e ON e.id = wp.episode_id JOIN titles t ON t.id = e.title_id
      WHERE wp.user_id = $1 GROUP BY t.id`,
    [userId],
  );
}

async function loadCandidates() {
  return q<Candidate & { kind: string; year: number; color: string; ink: string; image: string | null; tier_required: number; synopsis: string }>(
    `SELECT t.id, t.name, t.kind, t.year, t.genre, t.tags, t.color, t.ink, t.image, t.tier_required, t.synopsis,
            (SELECT count(*)::int FROM playback_sessions s JOIN episodes e ON e.id = s.episode_id
              WHERE e.title_id = t.id AND s.started_at > now() - interval '7 days') AS plays_7d
       FROM titles t WHERE t.status = 'published'`,
  );
}

export async function recommendations(user: User, limit = 10) {
  const [seen, cands, tier] = await Promise.all([loadSeen(user.id), loadCandidates(), userTier(user.id)]);
  const r = rank(seen, cands, limit);
  return { ...r, items: r.items.map((i) => ({ ...i, locked: (i as unknown as { tier_required: number }).tier_required > tier })) };
}

/** Everything the viewer home needs in one round trip. */
export async function home(user: User) {
  const [recs, cont, tier] = await Promise.all([
    recommendations(user, 10),
    q(
      `SELECT DISTINCT ON (t.id) t.id AS title_id, t.name, t.kind, t.genre, t.year, t.color, t.ink, t.image, t.synopsis, t.tier_required,
              e.id AS episode_id, e.name AS episode, wp.position_s::float AS position_s, wp.duration_s::float AS duration_s, wp.updated_at,
              d.name AS device
         FROM watch_progress wp JOIN episodes e ON e.id = wp.episode_id JOIN titles t ON t.id = e.title_id
         LEFT JOIN devices d ON d.id = wp.device_id
        WHERE wp.user_id = $1 AND NOT wp.completed AND t.status = 'published'
        ORDER BY t.id, wp.updated_at DESC`,
      [user.id],
    ),
    userTier(user.id),
  ]);
  const continueWatching = cont
    .sort((a, b) => +new Date(b.updated_at) - +new Date(a.updated_at))
    .slice(0, 8)
    .map((c) => ({ ...c, locked: c.tier_required > tier }));
  const top = recs.items[0];
  const hero = continueWatching[0] ? { ...continueWatching[0], mode: "resume" } : top ? { ...top, title_id: top.id, mode: "start" } : null;
  return { hero, continue_watching: continueWatching, recommendations: recs, plan_tier: tier };
}
