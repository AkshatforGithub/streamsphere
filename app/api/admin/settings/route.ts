import { authed } from "@/lib/auth";
import { body, route } from "@/lib/http";
import { changeSetting } from "@/lib/ops";
import { getSettings } from "@/lib/settings";

export const GET = route(async (req) => {
  await authed(req, "admin", "ops");
  return getSettings();
});
export const POST = route(async (req) => changeSetting(await authed(req, "admin"), await body(req)));
