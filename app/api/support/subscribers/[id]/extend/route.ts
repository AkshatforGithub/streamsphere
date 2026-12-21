import { authed } from "@/lib/auth";
import { extend } from "@/lib/billing";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";

export const POST = route<Ctx>(async (req, { params }) => extend(await authed(req, "support", "admin"), (await params).id, await body(req)));
