import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";
import { reorder } from "@/lib/playlists";

export const POST = route<Ctx>(async (req, { params }) => reorder(await authed(req, "viewer"), (await params).id, await body(req)));
