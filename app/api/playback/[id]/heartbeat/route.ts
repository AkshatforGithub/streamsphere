import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";
import { heartbeat } from "@/lib/playback";

export const POST = route<Ctx>(async (req, { params }) => heartbeat(await authed(req), (await params).id, await body(req)));
