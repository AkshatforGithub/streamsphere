import { authed } from "@/lib/auth";
import { account } from "@/lib/billing";
import { route } from "@/lib/http";

export const GET = route(async (req) => account(await authed(req, "viewer")));
