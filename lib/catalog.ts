import { z } from "zod";
import { audit, q, q1, tx } from "./db";
import { conflict, notFound, unprocessable } from "./http";
import { isStaff, type User } from "./auth";
import { userTier } from "./entitlements";

export const GENRES = ["documentary", "drama", "family", "thriller", "food", "music"] as const;
export const STATUSES = ["draft", "review", "published", "archived"] as const;

export const ListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  genre: z.enum(GENRES).optional(),
  status: z.enum(STATUSES).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(24),
});

export type TitleRow = {
  id: string; name: string; kind: string; synopsis: string; genre: string; tags: string[]; year: number;
  tier_required: number; status: string; color: string; ink: string; version: number; episode_count: number; locked: boolean;
};

const TITLE_COLS = `t.id, t.name, t.kind, t.synopsis, t.genre, t.tags, t.year, t.tier_required, t.status, t.color, t.ink, t.image, t.version,
  (SELECT count(*)::int FROM episodes e WHERE e.title_id = t.id) AS episode_count`;

export async function listTitles(user: User | null, input: unknown) {
  const f = ListQuery.parse(input);
  const tier = await userTier(user?.id ?? null);
  const staff = isStaff(user);
  const where: string[] = [];
  const args: unknown[] = [];
  const add = (sql: string, v: unknown) => { args.push(v); where.push(sql.replace("?", `$${args.length}`)); };
  if (!staff) where.push("t.status = 'published'");
  else if (f.status) add("t.status = ?", f.status);
  if (f.genre) add("t.genre = ?", f.genre);
  if (f.q) {
    args.push(`%${f.q}%`, f.q.toLowerCase());
    where.push(`(t.name ILIKE $${args.length - 1} OR t.synopsis ILIKE $${args.length - 1} OR $${args.length} = ANY(t.tags))`);
  }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const offset = (f.page - 1) * f.limit;
  const [items, total] = await Promise.all([
    q<TitleRow>(`SELECT ${TITLE_COLS}, t.tier_required > $${args.length + 1} AS locked FROM titles t ${w} ORDER BY t.published_at DESC NULLS LAST, t.name LIMIT ${f.limit} OFFSET ${offset}`, [...args, tier]),
    q1<{ n: number }>(`SELECT count(*)::int AS n FROM titles t ${w}`, args),
  ]);
  return { items, page: f.page, limit: f.limit, total: total?.n ?? 0, genres: GENRES };
}

export async function getTitle(user: User | null, id: string) {
  const tier = await userTier(user?.id ?? null);
  const t = await q1<TitleRow & { published_at: string | null }>(`SELECT ${TITLE_COLS}, t.published_at, t.tier_required > $2 AS locked FROM titles t WHERE t.id = $1`, [id, tier]);
  if (!t || (t.status !== "published" && !isStaff(user))) throw notFound("Title");
  const episodes = await q(
    `SELECT e.id, e.season, e.number, e.name,
            a.id AS asset_id, a.status AS asset_status, a.duration_s::float AS duration_s,
            wp.position_s::float AS position_s, wp.completed
       FROM episodes e
       LEFT JOIN LATERAL (SELECT id, status, duration_s FROM assets WHERE episode_id = e.id ORDER BY created_at DESC LIMIT 1) a ON true
       LEFT JOIN watch_progress wp ON wp.episode_id = e.id AND wp.user_id = $2
      WHERE e.title_id = $1 ORDER BY e.season, e.number`,
    [id, user?.id ?? null],
  );
  return { ...t, plan_tier: tier, episodes };
}

export const TitleInput = z.object({
  name: z.string().trim().min(1).max(120),
  kind: z.enum(["film", "series"]),
  synopsis: z.string().trim().max(600).default(""),
  genre: z.enum(GENRES),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(24)).max(8).default([]),
  year: z.number().int().min(1900).max(2100),
  tier_required: z.number().int().min(1).max(2).default(1),
  color: z.string().regex(/^#[0-9a-f]{6}$/i).default("#3b5bdb"),
  ink: z.string().regex(/^#[0-9a-f]{6}$/i).default("#f4efe9"),
});

export async function createTitle(user: User, input: unknown) {
  const t = TitleInput.parse(input);
  return tx(async (c) => {
    const row = await q1<{ id: string }>(
      `INSERT INTO titles (name, kind, synopsis, genre, tags, year, tier_required, color, ink, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
      [t.name, t.kind, t.synopsis, t.genre, t.tags, t.year, t.tier_required, t.color, t.ink, user.id], c,
    );
    if (t.kind === "film") await c.query("INSERT INTO episodes (title_id, season, number, name) VALUES ($1, 1, 1, 'Feature')", [row!.id]);
    await audit(c, "title", row!.id, "created", user.id, { name: t.name });
    return row!;
  });
}

export async function updateTitle(user: User, id: string, input: unknown) {
  const { version, ...rest } = TitleInput.partial().extend({ version: z.number().int() }).parse(input);
  const keys = Object.keys(rest) as (keyof typeof rest)[];
  if (!keys.length) throw unprocessable("Nothing to update", "empty_update");
  return tx(async (c) => {
    const sets = keys.map((k, i) => `${k} = $${i + 3}`).join(", ");
    const row = await q1<{ id: string; version: number }>(
      `UPDATE titles SET ${sets}, version = version + 1, updated_at = now() WHERE id = $1 AND version = $2 RETURNING id, version`,
      [id, version, ...keys.map((k) => rest[k])], c,
    );
    if (!row) {
      const exists = await q1("SELECT version FROM titles WHERE id = $1", [id], c);
      if (!exists) throw notFound("Title");
      throw conflict("Someone else changed this title. Reload and try again.", "stale_version", { current: exists.version });
    }
    await audit(c, "title", id, "updated", user.id, { fields: keys });
    return row;
  });
}

/** Mirrors the title_status_flow trigger so the API can explain a refused move. */
const FLOW: Record<string, string[]> = { draft: ["review"], review: ["draft", "published"], published: ["archived"], archived: ["draft"] };

const StatusInput = z.object({ to: z.enum(STATUSES) });

/** Publishing needs every episode to have a ready asset, checked in the same transaction as the move. */
export async function setStatus(user: User, id: string, input: unknown) {
  const { to } = StatusInput.parse(input);
  return tx(async (c) => {
    const t = await q1<{ status: string }>("SELECT status FROM titles WHERE id = $1 FOR UPDATE", [id], c);
    if (!t) throw notFound("Title");
    if (!FLOW[t.status]?.includes(to)) throw conflict(`A ${t.status} title cannot move to ${to}`, "invalid_transition");
    if (to === "published") {
      const missing = await q<{ name: string }>(
        `SELECT e.name FROM episodes e WHERE e.title_id = $1
           AND NOT EXISTS (SELECT 1 FROM assets a WHERE a.episode_id = e.id AND a.status = 'ready') ORDER BY e.season, e.number`,
        [id], c,
      );
      const count = await q1<{ n: number }>("SELECT count(*)::int AS n FROM episodes WHERE title_id = $1", [id], c);
      if (!count?.n) throw unprocessable("Add at least one episode before publishing", "no_episodes");
      if (missing.length) throw unprocessable(`Not ready to publish: ${missing.map((m) => m.name).join(", ")} has no ready video`, "assets_not_ready", { episodes: missing.map((m) => m.name) });
    }
    const row = await q1(
      `UPDATE titles SET status = $2, version = version + 1, updated_at = now(),
              published_at = CASE WHEN $2 = 'published' THEN now() ELSE published_at END
        WHERE id = $1 RETURNING id, status, version`,
      [id, to], c,
    );
    await audit(c, "title", id, `status:${t.status}->${to}`, user.id);
    return row;
  });
}

const EpisodeInput = z.object({ season: z.number().int().min(1).max(50).default(1), number: z.number().int().min(1).max(500), name: z.string().trim().min(1).max(120) });

export async function addEpisode(user: User, titleId: string, input: unknown) {
  const e = EpisodeInput.parse(input);
  return tx(async (c) => {
    const t = await q1<{ kind: string }>("SELECT kind FROM titles WHERE id = $1", [titleId], c);
    if (!t) throw notFound("Title");
    if (t.kind === "film") throw unprocessable("A film has a single feature episode", "film_has_one_episode");
    const row = await q1("INSERT INTO episodes (title_id, season, number, name) VALUES ($1, $2, $3, $4) RETURNING *", [titleId, e.season, e.number, e.name], c);
    await audit(c, "title", titleId, "episode_added", user.id, { number: e.number });
    return row;
  });
}
