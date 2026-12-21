import { authed } from "@/lib/auth";
import { background } from "@/lib/background";
import { checkout } from "@/lib/billing";
import { body, route } from "@/lib/http";
import { dispatchEmails } from "@/lib/notify";

export const POST = route(async (req) => {
  const out = await checkout(await authed(req), await body(req), req.headers.get("idempotency-key"));
  background(() => dispatchEmails());
  return Response.json(out, { status: out.replayed ? 200 : 201 });
});
