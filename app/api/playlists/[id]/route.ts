import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { route } from "@/lib/http";
import { deletePlaylist, getPlaylist } from "@/lib/playlists";

export const GET = route<Ctx>(async (req, { params }) => getPlaylist(await authed(req, "viewer"), (await params).id));
export const DELETE = route<Ctx>(async (req, { params }) => deletePlaylist(await authed(req, "viewer"), (await params).id));
