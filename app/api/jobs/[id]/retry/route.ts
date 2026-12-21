import { background } from "@/lib/background";
import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { route } from "@/lib/http";
import { retryDead, runDue } from "@/lib/jobs";

export const POST = route<Ctx>(async (req, { params }) => {
  const out = await retryDead(await authed(req, "ops", "admin"), (await params).id);
  background(() => runDue({ assetId: out.asset_id }));
  return out;
});
