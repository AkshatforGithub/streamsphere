import type { Ctx } from "@/lib/ctx";
import { q1 } from "@/lib/db";
import { notFound, route } from "@/lib/http";

export const GET = route<Ctx>(async (_req, { params }) => {
  const t = await q1<{ svg: string }>("SELECT svg FROM thumbnails WHERE id = $1", [(await params).id]);
  if (!t) throw notFound("Thumbnail");
  return new Response(t.svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" } });
});
