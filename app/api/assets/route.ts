import { authed } from "@/lib/auth";
import { params, route } from "@/lib/http";
import { listAssets, recentFailedUploads } from "@/lib/uploads";

export const GET = route(async (req) => {
  await authed(req, "editor", "ops", "admin");
  const [items, failed_uploads] = await Promise.all([listAssets(params(req).status), recentFailedUploads()]);
  return { items, failed_uploads };
});
