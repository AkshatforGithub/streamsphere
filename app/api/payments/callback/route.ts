import { applyEvent } from "@/lib/billing";
import { body, route } from "@/lib/http";

/** Sandbox payment provider callback. Repeated deliveries of one event are acknowledged and ignored. */
export const POST = route(async (req) => applyEvent(await body(req)));
