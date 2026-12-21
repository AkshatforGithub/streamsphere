import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { route } from "@/lib/http";
import { getAsset } from "@/lib/uploads";

export const GET = route<Ctx>(async (req, { params }) => {
  await authed(req, "editor", "ops", "admin");
  return getAsset((await params).id);
});
