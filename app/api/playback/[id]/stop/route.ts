import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { route } from "@/lib/http";
import { stop } from "@/lib/playback";

export const POST = route<Ctx>(async (req, { params }) => stop(await authed(req), (await params).id));
