import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { home } from "@/lib/recommend";

export const GET = route(async (req) => home(await authed(req, "viewer")));
