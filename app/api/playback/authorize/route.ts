import { authed } from "@/lib/auth";
import { body, route } from "@/lib/http";
import { authorize } from "@/lib/playback";

export const POST = route(async (req) => Response.json(await authorize(await authed(req), await body(req)), { status: 201 }));
