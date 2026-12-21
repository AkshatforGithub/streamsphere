import { authed } from "@/lib/auth";
import { searchSubscribers } from "@/lib/billing";
import { params, route } from "@/lib/http";

export const GET = route(async (req) => {
  await authed(req, "support", "admin");
  return { items: await searchSubscribers(params(req).q ?? "") };
});
