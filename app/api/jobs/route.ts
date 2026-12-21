import { authed } from "@/lib/auth";
import { params, route } from "@/lib/http";
import { listJobs } from "@/lib/jobs";

export const GET = route(async (req) => {
  await authed(req, "ops", "admin");
  return { items: await listJobs(params(req).state) };
});
