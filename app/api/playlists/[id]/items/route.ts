import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";
import { addItem } from "@/lib/playlists";

export const POST = route<Ctx>(async (req, { params }) => Response.json(await addItem(await authed(req, "viewer"), (await params).id, await body(req)), { status: 201 }));
