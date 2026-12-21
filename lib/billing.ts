import { z } from "zod";
import { audit, q, q1, tx, type Db } from "./db";
import { ApiError, badRequest, conflict, notFound, unprocessable } from "./http";
import { liveSub } from "./entitlements";
import { queueEmail } from "./notify";
import { revokeAll } from "./playback";
import { sandboxCharge } from "./sandbox";
import type { User } from "./auth";

const PERIOD = "30 days";
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export async function plans() {
  return q("SELECT id, name, tier, max_screens, price_cents FROM plans ORDER BY tier");
}

export async function account(user: User) {
  const [sub, all, payments, sessions, planList] = await Promise.all([
    liveSub(user.id),
    q1(`SELECT s.id, s.status, s.plan_id, p.name AS plan_name, s.current_period_end, s.ended_reason
          FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = $1 ORDER BY s.created_at DESC LIMIT 1`, [user.id]),
    q(`SELECT id, kind, purpose, plan_id, amount_cents, status, failure_reason, created_at FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20`, [user.id]),
    q(`SELECT s.id, d.name AS device, t.name AS title, e.name AS episode, s.started_at, s.last_heartbeat
         FROM playback_sessions s JOIN devices d ON d.id = s.device_id JOIN episodes e ON e.id = s.episode_id JOIN titles t ON t.id = e.title_id
        WHERE s.user_id = $1 AND s.status = 'active' AND s.last_heartbeat > now() - interval '2 minutes' ORDER BY s.started_at`, [user.id]),
    plans(),
  ]);
  return { live: sub, latest: all, payments, sessions, plans: planList };
}

const CheckoutInput = z.object({ plan_id: z.string().min(1), card: z.string().regex(/^\d{16}$/, "Use a 16-digit test card number") });

type Pay = { id: string; status: string; purpose: string; plan_id: string; subscription_id: string | null; amount_cents: number; provider_ref: string; failure_reason: string | null };

/**
 * Starts a subscription, renews it, or changes plan. The idempotency key makes a retried request return
 * the first result instead of charging twice. The sandbox result goes through the same handler as the callback.
 */
export async function checkout(user: User, input: unknown, idemKey: string | null) {
  if (user.role !== "viewer") throw new ApiError(403, "forbidden", "Only viewers have subscriptions");
  if (!idemKey || idemKey.length < 8 || idemKey.length > 100) throw badRequest("Send an idempotency-key header (8 to 100 characters)");
  const b = CheckoutInput.parse(input);
  // Checkouts for one user run one at a time, so a retry racing the original sees its payment.
  const started = await tx(async (c) => {
    await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`checkout:${user.id}`]);
    const prior = await q1<Pay>("SELECT * FROM payments WHERE user_id = $1 AND idempotency_key = $2", [user.id, idemKey], c);
    if (prior) return { prior };
    const plan = await q1<{ id: string; name: string; tier: number; price_cents: number }>("SELECT * FROM plans WHERE id = $1", [b.plan_id], c);
    if (!plan) throw notFound("Plan");
    const pendingPay = await q1("SELECT 1 FROM payments WHERE user_id = $1 AND status = 'pending' AND kind = 'charge'", [user.id], c);
    if (pendingPay) throw conflict("A payment is still being confirmed. Try again in a moment.", "payment_pending");
    const sub = await liveSub(user.id, c, true);
    let purpose: "new" | "renew" | "change";
    let subId: string;
    let amount = plan.price_cents;
    if (!sub) {
      await c.query("UPDATE subscriptions SET status = 'cancelled', ended_reason = 'replaced' WHERE user_id = $1 AND status = 'pending'", [user.id]);
      await c.query("UPDATE subscriptions SET status = 'expired', ended_reason = coalesce(ended_reason, 'period ended') WHERE user_id = $1 AND status = 'active'", [user.id]);
      subId = (await q1<{ id: string }>("INSERT INTO subscriptions (user_id, plan_id, status) VALUES ($1, $2, 'pending') RETURNING id", [user.id, plan.id], c))!.id;
      purpose = "new";
    } else if (sub.plan_id === plan.id) {
      purpose = "renew";
      subId = sub.id;
    } else {
      purpose = "change";
      subId = sub.id;
      const cur = await q1<{ price_cents: number }>("SELECT price_cents FROM plans WHERE id = $1", [sub.plan_id], c);
      const daysLeft = Math.max(0, (new Date(sub.current_period_end).getTime() - Date.now()) / 86400000);
      // Upgrades pay the difference for the days left; downgrades cost nothing and apply now.
      amount = Math.max(0, Math.round(((plan.price_cents - cur!.price_cents) * Math.min(daysLeft, 30)) / 30));
    }
    const pay = await q1<Pay>(
      `INSERT INTO payments (user_id, subscription_id, plan_id, kind, purpose, amount_cents, status, idempotency_key, provider_ref)
       VALUES ($1, $2, $3, 'charge', $4, $5, 'pending', $6, $7) RETURNING *`,
      [user.id, subId, plan.id, purpose, amount, idemKey, `sbx_${crypto.randomUUID()}`], c,
    );
    return { pay };
  });
  if ("prior" in started) return { payment: started.prior, replayed: true };
  const pay = started.pay;

  const result = await sandboxCharge(b.card, pay!.amount_cents);
  if (result.status !== "pending")
    await applyEvent({ event_id: result.event_id, provider_ref: pay!.provider_ref, outcome: result.status, reason: result.status === "failed" ? result.reason : undefined });
  return { payment: await q1<Pay>("SELECT * FROM payments WHERE id = $1", [pay!.id]), replayed: false };
}

export const EventInput = z.object({
  event_id: z.string().min(4).max(100),
  provider_ref: z.string().min(4).max(100),
  outcome: z.enum(["succeeded", "failed"]),
  reason: z.string().max(100).optional(),
});

/** Provider callback. Each event id is handled once; a payment that is already settled is left alone. */
export async function applyEvent(input: unknown) {
  const ev = EventInput.parse(input);
  return tx(async (c) => {
    const fresh = await c.query("INSERT INTO payment_events (event_id, provider_ref, outcome) VALUES ($1, $2, $3) ON CONFLICT (event_id) DO NOTHING", [ev.event_id, ev.provider_ref, ev.outcome]);
    if (!fresh.rowCount) return { duplicate: true };
    const pay = await q1<Pay & { user_id: string; email: string; plan_name: string }>(
      `SELECT p.*, u.email, pl.name AS plan_name FROM payments p JOIN users u ON u.id = p.user_id JOIN plans pl ON pl.id = p.plan_id
        WHERE p.provider_ref = $1 FOR UPDATE OF p`,
      [ev.provider_ref], c,
    );
    if (!pay) throw notFound("Payment");
    if (pay.status !== "pending") return { duplicate: false, ignored: true, status: pay.status };

    if (ev.outcome === "failed") {
      await c.query("UPDATE payments SET status = 'failed', failure_reason = $2 WHERE id = $1", [pay.id, ev.reason ?? "declined"]);
      if (pay.purpose === "new") await c.query("UPDATE subscriptions SET status = 'cancelled', ended_reason = 'payment failed' WHERE id = $1 AND status = 'pending'", [pay.subscription_id]);
      await queueEmail(c, pay.user_id, pay.email, "payment_failed", "Your payment did not go through", `We couldn't charge ${money(pay.amount_cents)} for ${pay.plan_name}: ${ev.reason ?? "declined"}.`);
      return { duplicate: false, status: "failed" };
    }

    await c.query("UPDATE payments SET status = 'succeeded' WHERE id = $1", [pay.id]);
    if (pay.purpose === "new") {
      await c.query(
        `UPDATE subscriptions SET status = 'active', current_period_start = now(), current_period_end = now() + interval '${PERIOD}', updated_at = now()
          WHERE id = $1 AND status = 'pending'`,
        [pay.subscription_id],
      );
      await queueEmail(c, pay.user_id, pay.email, "subscription_started", `Welcome to StreamSphere ${pay.plan_name}`, `Your ${pay.plan_name} plan is active.`);
    } else if (pay.purpose === "renew") {
      await c.query(
        `UPDATE subscriptions SET current_period_end = greatest(current_period_end, now()) + interval '${PERIOD}', updated_at = now() WHERE id = $1`,
        [pay.subscription_id],
      );
      await queueEmail(c, pay.user_id, pay.email, "subscription_renewed", "Your plan is renewed", `${pay.plan_name} is paid for another 30 days.`);
    } else {
      await c.query("UPDATE subscriptions SET plan_id = $2, updated_at = now() WHERE id = $1", [pay.subscription_id, pay.plan_id]);
      // Screens may have shrunk: open sessions start again under the new plan.
      await revokeAll(c, pay.user_id, "plan changed");
      await queueEmail(c, pay.user_id, pay.email, "plan_changed", `You're now on ${pay.plan_name}`, `Your plan changed to ${pay.plan_name}.`);
    }
    await audit(c, "subscription", pay.subscription_id!, `payment_${pay.purpose}`, pay.user_id, { payment: pay.id, amount_cents: pay.amount_cents });
    return { duplicate: false, status: "succeeded" };
  });
}

async function endSub(c: Db, userId: string, reason: string) {
  const s = await q1<{ id: string; email: string }>(
    `UPDATE subscriptions s SET status = 'cancelled', ended_reason = $2, updated_at = now() FROM users u
      WHERE s.user_id = $1 AND u.id = s.user_id AND s.status = 'active' RETURNING s.id, u.email`,
    [userId, reason], c,
  );
  if (!s) throw unprocessable("There is no active plan to end", "no_active_plan");
  const revoked = await revokeAll(c, userId, reason);
  await queueEmail(c, userId, s.email, "subscription_ended", "Your plan has ended", `Your plan ended: ${reason}.`);
  return { subscription_id: s.id, revoked_sessions: revoked };
}

export async function cancel(user: User) {
  return tx(async (c) => {
    const out = await endSub(c, user.id, "cancelled by you");
    await audit(c, "subscription", out.subscription_id, "cancelled", user.id);
    return out;
  });
}

/** Ends plans whose paid period is over, settles payments the provider never confirmed, and closes idle sessions. */
export async function sweep() {
  return tx(async (c) => {
    const expired = await q<{ id: string; user_id: string; email: string }>(
      `UPDATE subscriptions s SET status = 'expired', ended_reason = 'period ended', updated_at = now() FROM users u
        WHERE u.id = s.user_id AND s.status = 'active' AND s.current_period_end <= now() RETURNING s.id, s.user_id, u.email`,
      [], c,
    );
    for (const s of expired) {
      await revokeAll(c, s.user_id, "subscription expired");
      await queueEmail(c, s.user_id, s.email, "subscription_expired", "Your plan has expired", "Renew to keep watching.");
    }
    const stuck = await q<{ id: string; purpose: string; subscription_id: string }>(
      `UPDATE payments SET status = 'failed', failure_reason = 'provider timeout'
        WHERE status = 'pending' AND created_at < now() - interval '15 minutes' RETURNING id, purpose, subscription_id`,
      [], c,
    );
    for (const p of stuck) if (p.purpose === "new") await c.query("UPDATE subscriptions SET status = 'cancelled', ended_reason = 'payment failed' WHERE id = $1 AND status = 'pending'", [p.subscription_id]);
    const idle = await c.query(
      "UPDATE playback_sessions SET status = 'expired', ended_at = now(), ended_reason = 'no heartbeat' WHERE status = 'active' AND last_heartbeat < now() - interval '2 minutes'",
    );
    return { expired_subscriptions: expired.length, failed_payments: stuck.length, expired_sessions: idle.rowCount ?? 0 };
  });
}

// ---- support ----

export async function searchSubscribers(term = "") {
  return q(
    `SELECT u.id, u.name, u.email, s.status, s.plan_id, p.name AS plan_name, s.current_period_end,
            s.status = 'active' AND s.current_period_end > now() AS live,
            (SELECT count(*)::int FROM playback_denials d WHERE d.user_id = u.id AND d.at > now() - interval '7 days') AS denials_7d
       FROM users u
       LEFT JOIN LATERAL (SELECT * FROM subscriptions WHERE user_id = u.id ORDER BY created_at DESC LIMIT 1) s ON true
       LEFT JOIN plans p ON p.id = s.plan_id
      WHERE u.role = 'viewer' AND (u.name ILIKE $1 OR u.email ILIKE $1) ORDER BY u.name LIMIT 50`,
    [`%${term.slice(0, 60)}%`],
  );
}

export async function subscriberDetail(userId: string) {
  const u = await q1<User>("SELECT id, name, email, role FROM users WHERE id = $1 AND role = 'viewer'", [userId]);
  if (!u) throw notFound("Subscriber");
  const [acc, denials, subs] = await Promise.all([
    account(u),
    q("SELECT d.reason, d.at, t.name AS title FROM playback_denials d LEFT JOIN episodes e ON e.id = d.episode_id LEFT JOIN titles t ON t.id = e.title_id WHERE d.user_id = $1 ORDER BY d.at DESC LIMIT 15", [userId]),
    q("SELECT s.id, s.status, p.name AS plan_name, s.current_period_start, s.current_period_end, s.ended_reason, s.created_at FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.user_id = $1 ORDER BY s.created_at DESC", [userId]),
  ]);
  return { user: u, ...acc, denials, subscriptions: subs };
}

const Reason = z.object({ reason: z.string().trim().min(3).max(200) });

/** Support goodwill: adds days to a live plan, or brings back a lapsed one for that many days. */
export async function extend(staff: User, userId: string, input: unknown) {
  const b = Reason.extend({ days: z.number().int().min(1).max(30) }).parse(input);
  return tx(async (c) => {
    const s = await q1<{ id: string; status: string; live: boolean }>(
      `SELECT id, status, status = 'active' AND current_period_end > now() AS live FROM subscriptions
        WHERE user_id = $1 AND status IN ('active', 'expired') ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
      [userId], c,
    );
    if (!s) throw unprocessable("This subscriber has no plan to extend", "no_plan");
    const other = await q1("SELECT 1 FROM subscriptions WHERE user_id = $1 AND status IN ('active', 'pending') AND id <> $2", [userId, s.id], c);
    if (other) throw conflict("This subscriber already has another live plan", "subscription_exists");
    const row = await q1(
      `UPDATE subscriptions SET status = 'active', ended_reason = NULL, updated_at = now(),
              current_period_end = greatest(current_period_end, now()) + make_interval(days => $2)
        WHERE id = $1 RETURNING id, status, current_period_end`,
      [s.id, b.days], c,
    );
    await audit(c, "subscription", s.id, "extended", staff.id, { days: b.days, reason: b.reason, was: s.live ? "live" : s.status });
    const u = await q1<{ email: string }>("SELECT email FROM users WHERE id = $1", [userId], c);
    await queueEmail(c, userId, u!.email, "plan_extended", "We added days to your plan", `${b.days} day(s) were added by our support team.`);
    return row;
  });
}

export async function refund(staff: User, paymentId: string, input: unknown) {
  const b = Reason.parse(input);
  return tx(async (c) => {
    const p = await q1<Pay & { user_id: string }>("SELECT * FROM payments WHERE id = $1 FOR UPDATE", [paymentId], c);
    if (!p) throw notFound("Payment");
    if (p.status === "refunded") throw conflict("This payment was already refunded", "already_refunded");
    if (p.status !== "succeeded" || p.amount_cents === 0) throw unprocessable("Only a paid, successful charge can be refunded", "not_refundable");
    await c.query("UPDATE payments SET status = 'refunded' WHERE id = $1", [p.id]);
    const r = await q1(
      `INSERT INTO payments (user_id, subscription_id, plan_id, kind, purpose, amount_cents, status, idempotency_key, provider_ref, refund_of)
       VALUES ($1, $2, $3, 'refund', 'refund', $4, 'succeeded', $5, $6, $7) RETURNING id, amount_cents`,
      [p.user_id, p.subscription_id, p.plan_id, p.amount_cents, `refund-${p.id}`, `sbx_re_${crypto.randomUUID()}`, p.id], c,
    );
    await audit(c, "payment", p.id, "refunded", staff.id, { reason: b.reason, amount_cents: p.amount_cents });
    const u = await q1<{ email: string }>("SELECT email FROM users WHERE id = $1", [p.user_id], c);
    await queueEmail(c, p.user_id, u!.email, "refund", "Your refund is on its way", `${money(p.amount_cents)} was refunded.`);
    return r;
  });
}

export async function endAccess(staff: User, userId: string, input: unknown) {
  const b = Reason.parse(input);
  return tx(async (c) => {
    const out = await endSub(c, userId, b.reason);
    await audit(c, "subscription", out.subscription_id, "ended_by_support", staff.id, { reason: b.reason });
    return out;
  });
}

