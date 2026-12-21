import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { dispatchEmails } from "@/lib/notify";

export const POST = route(async (req) => {
  await authed(req, "ops", "support", "admin");
  return dispatchEmails();
});
