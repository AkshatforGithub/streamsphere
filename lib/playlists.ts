import { z } from "zod";
import { pool, q, q1, tx, type Db } from "./db";
import { notFound, unprocessable } from "./http";
import { userTier } from "./entitlements";
import type { User } from "./auth";

/** Every playlist query is scoped to the owner in SQL, so another user's id is simply not found. */
async function owned(db: Db, user: User, id: string, lock = false) {
  const p = await q1<{ id: string; name: string }>(`SELECT id, name FROM playlists WHERE id = $1 AND user_id = $2 ${lock ? "FOR UPDATE" : ""}`, [id, user.id], db);
  if (!p) throw notFound("Playlist");
  return p;
}

export async function listPlaylists(user: User) {
  return q(
    `SELECT p.id, p.name, p.created_at, count(i.title_id)::int AS items,
            coalesce(array_agg(t.color ORDER BY i.position) FILTER (WHERE t.id IS NOT NULL), '{}') AS colors,
            coalesce(array_agg(t.image ORDER BY i.position) FILTER (WHERE t.id IS NOT NULL), '{}') AS images
       FROM playlists p LEFT JOIN playlist_items i ON i.playlist_id = p.id LEFT JOIN titles t ON t.id = i.title_id
      WHERE p.user_id = $1 GROUP BY p.id ORDER BY p.created_at`,
    [user.id],
  );
}

export async function getPlaylist(user: User, id: string) {
  const p = await owned(pool, user, id);
  const tier = await userTier(user.id);
  const items = await q(
    `SELECT t.id, t.name, t.kind, t.genre, t.year, t.color, t.ink, t.image, t.status, i.position, t.tier_required > $2 AS locked
       FROM playlist_items i JOIN titles t ON t.id = i.title_id WHERE i.playlist_id = $1 ORDER BY i.position`,
    [id, tier],
  );
  return { ...p, items };
}

const Name = z.object({ name: z.string().trim().min(1).max(60) });

export async function createPlaylist(user: User, input: unknown) {
  const { name } = Name.parse(input);
  return q1("INSERT INTO playlists (user_id, name) VALUES ($1, $2) RETURNING id, name", [user.id, name]);
}

export async function deletePlaylist(user: User, id: string) {
  const r = await q1("DELETE FROM playlists WHERE id = $1 AND user_id = $2 RETURNING id", [id, user.id]);
  if (!r) throw notFound("Playlist");
  return { ok: true };
}

export async function addItem(user: User, id: string, input: unknown) {
  const { title_id } = z.object({ title_id: z.string().min(1) }).parse(input);
  return tx(async (c) => {
    await owned(c, user, id, true);
    const t = await q1("SELECT 1 FROM titles WHERE id = $1 AND status = 'published'", [title_id], c);
    if (!t) throw notFound("Title");
    return q1(
      `INSERT INTO playlist_items (playlist_id, title_id, position)
       VALUES ($1, $2, (SELECT coalesce(max(position) + 1, 0) FROM playlist_items WHERE playlist_id = $1)) RETURNING title_id, position`,
      [id, title_id], c,
    );
  });
}

/** Removing an item closes the gap so positions stay 0..n-1. */
export async function removeItem(user: User, id: string, titleId: string) {
  return tx(async (c) => {
    await owned(c, user, id, true);
    const r = await q1<{ position: number }>("DELETE FROM playlist_items WHERE playlist_id = $1 AND title_id = $2 RETURNING position", [id, titleId], c);
    if (!r) throw notFound("Playlist item");
    await c.query("UPDATE playlist_items SET position = position - 1 WHERE playlist_id = $1 AND position > $2", [id, r.position]);
    return { ok: true };
  });
}

export async function reorder(user: User, id: string, input: unknown) {
  const { title_ids } = z.object({ title_ids: z.array(z.string().min(1)).max(500) }).parse(input);
  return tx(async (c) => {
    await owned(c, user, id, true);
    const cur = (await q<{ title_id: string }>("SELECT title_id FROM playlist_items WHERE playlist_id = $1", [id], c)).map((r) => r.title_id);
    const same = cur.length === title_ids.length && new Set(title_ids).size === title_ids.length && title_ids.every((t) => cur.includes(t));
    if (!same) throw unprocessable("The new order must list each title in the playlist exactly once", "order_mismatch");
    // The position constraint is deferred, so the swap is checked once at commit.
    await c.query(
      "UPDATE playlist_items i SET position = o.ord - 1 FROM unnest($2::text[]) WITH ORDINALITY o(title_id, ord) WHERE i.playlist_id = $1 AND i.title_id = o.title_id",
      [id, title_ids],
    );
    return { ok: true };
  });
}
