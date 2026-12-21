import { authed, maybeUser } from "@/lib/auth";
import { createTitle, listTitles } from "@/lib/catalog";
import { body, params, route } from "@/lib/http";

export const GET = route(async (req) => listTitles(await maybeUser(req), params(req)));

export const POST = route(async (req) => {
  const u = await authed(req, "editor", "admin");
  return Response.json(await createTitle(u, await body(req)), { status: 201 });
});
