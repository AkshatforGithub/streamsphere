import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { recommendations } from "@/lib/recommend";

export const GET = route(async (req) => recommendations(await authed(req, "viewer")));
