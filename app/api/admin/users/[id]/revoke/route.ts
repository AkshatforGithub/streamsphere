import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";
import { revokeUser } from "@/lib/ops";

export const POST = route<Ctx>(async (req, { params }) => revokeUser(await authed(req, "admin"), (await params).id, await body(req)));
