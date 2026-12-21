import { authed } from "@/lib/auth";
import { cancel } from "@/lib/billing";
import { route } from "@/lib/http";

export const POST = route(async (req) => cancel(await authed(req, "viewer")));
