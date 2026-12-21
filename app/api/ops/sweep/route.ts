import { authed } from "@/lib/auth";
import { sweep } from "@/lib/billing";
import { route } from "@/lib/http";

export const POST = route(async (req) => {
  await authed(req, "ops", "support", "admin");
  return sweep();
});
