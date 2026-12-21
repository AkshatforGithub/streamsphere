import { authed } from "@/lib/auth";
import { body, route } from "@/lib/http";
import { saveProgress } from "@/lib/playback";

export const POST = route(async (req) => saveProgress(await authed(req), await body(req)));
