import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { auditLog } from "@/lib/ops";

export const GET = route(async (req) => {
  await authed(req, "admin");
  return { items: await auditLog() };
});
