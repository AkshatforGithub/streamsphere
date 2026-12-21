import { authed } from "@/lib/auth";
import { route } from "@/lib/http";
import { removeItem } from "@/lib/playlists";

type C = { params: Promise<{ id: string; titleId: string }> };
export const DELETE = route<C>(async (req, { params }) => {
  const { id, titleId } = await params;
  return removeItem(await authed(req, "viewer"), id, titleId);
});
