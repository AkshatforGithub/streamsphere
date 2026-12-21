import { beforeAll, describe, expect, it } from "vitest";
import * as checkout from "@/app/api/subscriptions/checkout/route";
import * as cancel from "@/app/api/subscriptions/cancel/route";
import * as callback from "@/app/api/payments/callback/route";
import * as authorize from "@/app/api/playback/authorize/route";
import * as extend from "@/app/api/support/subscribers/[id]/extend/route";
import * as endAccess from "@/app/api/support/subscribers/[id]/end-access/route";
import * as refund from "@/app/api/support/payments/[id]/refund/route";
import * as sweep from "@/app/api/ops/sweep/route";
import * as dispatch from "@/app/api/notifications/dispatch/route";
import { pool, q, q1 } from "@/lib/db";
import { setSetting } from "@/lib/settings";
import { call, resetDb } from "./helpers";

const GOOD = "4242424242424242";
const pay = (user: string, plan_id: string, card: string, key: string) => call(checkout, user, { plan_id, card }, {}, { "idempotency-key": key });
const sub = (user: string) => q1("SELECT plan_id, status, current_period_end FROM subscriptions WHERE user_id = $1 AND status IN ('active', 'pending')", [user]);

describe("subscriptions and payments", () => {
  beforeAll(resetDb);

  it("renews a lapsed plan once, even when the request is retried", async () => {
    expect((await call(checkout, "u-lena", { plan_id: "premium", card: GOOD })).status).toBe(400);
    const a = await pay("u-lena", "premium", GOOD, "lena-renew-0001");
    expect(a.status).toBe(201);
    expect(a.json.payment).toMatchObject({ status: "succeeded", purpose: "new", amount_cents: 1299 });
    const again = await pay("u-lena", "premium", GOOD, "lena-renew-0001");
    expect(again.status).toBe(200);
    expect(again.json.replayed).toBe(true);
    expect((await q("SELECT 1 FROM payments WHERE user_id = 'u-lena' AND idempotency_key = 'lena-renew-0001'")).length).toBe(1);
    expect((await sub("u-lena"))!.status).toBe("active");
    const play = await call(authorize, "u-lena", { episode_id: "t-saffron-street-e1", device_id: "d-lena-tablet" });
    expect(play.status).toBe(201);
  });

  it("a declined card changes nothing; an upgrade charges the prorated difference", async () => {
    const no = await pay("u-theo", "premium", "4000000000000002", "theo-up-0001");
    expect(no.json.payment).toMatchObject({ status: "failed", failure_reason: "card_declined" });
    expect((await sub("u-theo"))!.plan_id).toBe("basic");
    await call(authorize, "u-theo", { episode_id: "t-whiteout-e1", device_id: "d-theo-laptop" });
    const up = await pay("u-theo", "premium", GOOD, "theo-up-0002");
    expect(up.json.payment.status).toBe("succeeded");
    expect(up.json.payment.amount_cents).toBeGreaterThan(220);
    expect(up.json.payment.amount_cents).toBeLessThan(240);
    expect((await sub("u-theo"))!.plan_id).toBe("premium");
    expect((await q("SELECT 1 FROM playback_sessions WHERE user_id = 'u-theo' AND status = 'active'")).length).toBe(0);
    expect((await call(authorize, "u-theo", { episode_id: "t-undertow-e1", device_id: "d-theo-laptop" })).status).toBe(201);
  });

  it("settles a slow payment from the callback, once", async () => {
    const before = (await sub("u-nia"))!.current_period_end as Date;
    const p = await pay("u-nia", "premium", "4000000000000119", "nia-renew-0001");
    expect(p.json.payment.status).toBe("pending");
    expect((await pay("u-nia", "premium", GOOD, "nia-renew-0002")).json.error.code).toBe("payment_pending");
    const ev = { event_id: "evt_nia_1", provider_ref: p.json.payment.provider_ref, outcome: "succeeded" };
    expect((await call(callback, undefined, ev)).json).toMatchObject({ duplicate: false, status: "succeeded" });
    expect((await call(callback, undefined, ev)).json.duplicate).toBe(true);
    expect((await call(callback, undefined, { ...ev, event_id: "evt_nia_2" })).json.ignored).toBe(true);
    const after = (await sub("u-nia"))!.current_period_end as Date;
    expect(Math.round((after.getTime() - before.getTime()) / 86400000)).toBe(30);
    expect((await call(callback, undefined, { ...ev, provider_ref: "sbx_nope", event_id: "evt_x" })).status).toBe(404);
  });

  it("cancelling ends access and open sessions", async () => {
    await call(authorize, "u-mira", { episode_id: "t-last-caravan-e1", device_id: "d-mira-tv" });
    const c = await call(cancel, "u-mira", {});
    expect(c.json.revoked_sessions).toBe(1);
    expect((await call(authorize, "u-mira", { episode_id: "t-last-caravan-e1", device_id: "d-mira-tv" })).json.error.code).toBe("subscription_inactive");
    expect((await call(cancel, "u-mira", {})).status).toBe(422);
  });

  it("the sweep expires finished periods", async () => {
    await pool.query("UPDATE subscriptions SET current_period_end = now() - interval '1 minute' WHERE user_id = 'u-nia' AND status = 'active'");
    expect((await call(sweep, "u-nia", {})).status).toBe(403);
    const r = await call(sweep, "u-ravi", {});
    expect(r.json.expired_subscriptions).toBe(1);
  });

  it("support can extend, refund once and end access, with an audit trail", async () => {
    expect((await call(extend, "u-mira", { days: 3, reason: "goodwill" }, { id: "u-nia" })).status).toBe(403);
    const e = await call(extend, "u-sam", { days: 7, reason: "outage goodwill" }, { id: "u-nia" });
    expect(e.json.status).toBe("active");
    expect((await call(extend, "u-sam", { days: 90, reason: "too long" }, { id: "u-nia" })).status).toBe(400);
    const r1 = await call(refund, "u-sam", { reason: "double charged" }, { id: "p-nia-1" });
    expect(r1.json.amount_cents).toBe(1299);
    expect((await call(refund, "u-sam", { reason: "again" }, { id: "p-nia-1" })).json.error.code).toBe("already_refunded");
    expect((await call(refund, "u-sam", { reason: "declined one" }, { id: "p-lena-2" })).status).toBe(422);
    expect((await call(endAccess, "u-sam", { reason: "chargeback filed" }, { id: "u-nia" })).status).toBe(200);
    const audit = await q("SELECT action FROM audit_log WHERE actor = 'u-sam' ORDER BY id");
    expect(audit.map((a) => a.action)).toEqual(["extended", "refunded", "ended_by_support"]);
  });

  it("emails retry through a mail outage and give up after three tries", async () => {
    await setSetting("email_outage", true);
    for (let i = 0; i < 3; i++) await call(dispatch, "u-ravi", {});
    await setSetting("email_outage", false);
    const failed = await q1<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE status = 'failed' AND attempts = 3");
    expect(failed!.n).toBeGreaterThan(3);
    await pool.query("INSERT INTO notifications (to_email, kind, subject, body) VALUES ('x@streamsphere.test', 'test', 'hi', 'hi')");
    expect((await call(dispatch, "u-ravi", {})).json.sent).toBe(1);
  });
});
