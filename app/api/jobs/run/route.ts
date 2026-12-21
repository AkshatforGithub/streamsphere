import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { runDue } from "@/lib/jobs";

export const POST = route(async (req) => {
  await authed(req, "ops", "admin");
  return runDue();
});
