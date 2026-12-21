import { background } from "@/lib/background";
import { authed } from "@/lib/auth";
import type { Ctx } from "@/lib/ctx";
import { route } from "@/lib/http";
import { runDue } from "@/lib/jobs";
import { uploadAsset } from "@/lib/uploads";

export const POST = route<Ctx>(async (req, { params }) => {
  const u = await authed(req, "editor", "ops", "admin");
  const out = await uploadAsset(u, (await params).id, await req.formData());
  const assetId = (out.asset as { id: string }).id;
  // Process right after the response is sent; ops can also run due jobs by hand.
  if (!out.duplicate) background(() => runDue({ assetId }));
  return Response.json(out, { status: out.duplicate ? 200 : 201 });
});
