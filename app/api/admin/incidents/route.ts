import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { incidents } from "@/lib/ops";

export const GET = route(async (req) => {
  await authed(req, "admin", "ops");
  return incidents();
});
