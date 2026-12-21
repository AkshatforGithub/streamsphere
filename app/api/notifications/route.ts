import { authed } from "@/lib/auth";
import { q } from "@/lib/db";
import { route } from "@/lib/http";

export const GET = route(async (req) => {
  await authed(req, "ops", "support", "admin");
  return { items: await q("SELECT id, to_email, kind, subject, status, attempts, last_error, created_at, sent_at FROM notifications ORDER BY created_at DESC LIMIT 50") };
});
