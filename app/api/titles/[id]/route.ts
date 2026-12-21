import { authed, maybeUser } from "@/lib/auth";
import { getTitle, updateTitle } from "@/lib/catalog";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";

export const GET = route<Ctx>(async (req, { params }) => getTitle(await maybeUser(req), (await params).id));

export const PATCH = route<Ctx>(async (req, { params }) => {
  const u = await authed(req, "editor", "admin");
  return updateTitle(u, (await params).id, await body(req));
});
