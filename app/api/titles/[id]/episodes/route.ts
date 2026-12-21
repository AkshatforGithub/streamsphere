import { authed } from "@/lib/auth";
import { addEpisode } from "@/lib/catalog";
import type { Ctx } from "@/lib/ctx";
import { body, route } from "@/lib/http";

export const POST = route<Ctx>(async (req, { params }) => {
  const u = await authed(req, "editor", "admin");
  return Response.json(await addEpisode(u, (await params).id, await body(req)), { status: 201 });
});
