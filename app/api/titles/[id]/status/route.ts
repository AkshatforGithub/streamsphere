import { authed } from "@/lib/auth";
import { setStatus } from "@/lib/catalog";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";

export const POST = route<Ctx>(async (req, { params }) => setStatus(await authed(req, "editor", "admin"), (await params).id, await body(req)));
