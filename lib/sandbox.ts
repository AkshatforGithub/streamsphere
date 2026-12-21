/** Sandbox card processor. Test cards decide the outcome; nothing leaves the app. */
export const TEST_CARDS = {
  "4242424242424242": "succeeded",
  "4000000000000002": "card_declined",
  "4000000000000119": "timeout",
} as const;

export type ChargeResult =
  | { status: "succeeded"; event_id: string }
  | { status: "failed"; event_id: string; reason: string }
  | { status: "pending" };

export async function sandboxCharge(card: string, amountCents: number): Promise<ChargeResult> {
  const outcome = TEST_CARDS[card as keyof typeof TEST_CARDS] ?? "card_declined";
  if (amountCents === 0 || outcome === "succeeded") return { status: "succeeded", event_id: `evt_${crypto.randomUUID()}` };
  // The provider took the charge but did not answer in time; its callback settles it later.
  if (outcome === "timeout") return { status: "pending" };
  return { status: "failed", event_id: `evt_${crypto.randomUUID()}`, reason: outcome };
}

/** Sandbox mailer: fails while the email outage switch is on. */
export async function sandboxSend(outage: boolean) {
  if (outage) throw new Error("SMTP relay unavailable (421)");
  return { id: `msg_${crypto.randomUUID()}` };
}
