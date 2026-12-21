import { authed } from "@/lib/auth";
import { subscriberDetail } from "@/lib/billing";
import type { Ctx } from "@/lib/ctx";
import { route } from "@/lib/http";

export const GET = route<Ctx>(async (req, { params }) => {
  await authed(req, "support", "admin");
  return subscriberDetail((await params).id);
});
