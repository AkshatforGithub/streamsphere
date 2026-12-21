import { authed } from "@/lib/auth";
import { body, route } from "@/lib/http";
import { createPlaylist, listPlaylists } from "@/lib/playlists";

export const GET = route(async (req) => ({ items: await listPlaylists(await authed(req, "viewer")) }));
export const POST = route(async (req) => Response.json(await createPlaylist(await authed(req, "viewer"), await body(req)), { status: 201 }));
