import { after } from "next/server";
import { log } from "./http";

/** Runs work after the response is sent. Outside a request (tests, scripts) the caller runs jobs itself. */
export function background(fn: () => Promise<unknown>) {
  try {
    after(() => fn().catch((e) => log("error", "background task failed", { err: String((e as Error)?.message ?? e) })));
  } catch {
    // no request scope
  }
}
