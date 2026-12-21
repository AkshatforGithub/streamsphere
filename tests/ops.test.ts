import { beforeAll, describe, expect, it } from "vitest";
import * as analytics from "@/app/api/admin/analytics/route";
import * as incidents from "@/app/api/admin/incidents/route";
import * as settings from "@/app/api/admin/settings/route";
import * as revoke from "@/app/api/admin/users/[id]/revoke/route";
import * as auditRoute from "@/app/api/admin/audit/route";
import * as authorize from "@/app/api/playback/authorize/route";
import * as ready from "@/app/api/ready/route";
import { pool } from "@/lib/db";
import { call, ctx, req, resetDb } from "./helpers";

const get = async (mod: { GET: (r: Request, c: never) => Promise<Response> }, user: string) => {
  const r = await mod.GET(req("GET", "/x", user), ctx({}) as never);
  return { status: r.status, json: await r.json() };
};
const check = (j: { checks: { id: string; status: string }[] }, id: string) => j.checks.find((c) => c.id === id)!.status;

describe("ops and incidents", () => {
  beforeAll(resetDb);

  it("reports analytics to admins only", async () => {
    expect((await get(analytics, "u-mira")).status).toBe(403);
    const a = (await get(analytics, "u-ada")).json;
    expect(a.plays_by_day).toHaveLength(7);
    expect(a.plays_7d).toBeGreaterThan(20);
    expect(a.denials_7d.map((d: { reason: string }) => d.reason)).toContain("subscription_inactive");
    expect(a.jobs_30d.dead).toBe(1);
    expect(a.subscribers).toEqual([{ plan: "Basic", n: 1 }, { plan: "Premium", n: 2 }]);
  });

  it("flags the seeded failed transcode and an entitlement mismatch", async () => {
    let j = (await get(incidents, "u-ravi")).json;
    expect(check(j, "transcoding")).toBe("critical");
    expect(check(j, "entitlements")).toBe("ok");
    const s = await call(authorize, "u-theo", { episode_id: "t-ice-line-e1", device_id: "d-theo-laptop" });
    await pool.query("UPDATE subscriptions SET current_period_end = now() - interval '1 second' WHERE id = 's-theo'");
    j = (await get(incidents, "u-ravi")).json;
    expect(check(j, "entitlements")).toBe("critical");
    await pool.query("UPDATE subscriptions SET current_period_end = now() + interval '10 days' WHERE id = 's-theo'");
    const r = await call(revoke, "u-ada", { reason: "incident drill" }, { id: "u-theo" });
    expect(r.json.revoked_sessions).toBe(1);
    expect((await call(revoke, "u-ravi", { reason: "x" }, { id: "u-theo" })).status).toBe(403);
    expect(s.status).toBe(201);
  });

  it("simulates a storage outage and high latency", async () => {
    expect((await call(settings, "u-ada", { key: "storage_outage", value: "yes" })).status).toBe(400);
    await call(settings, "u-ada", { key: "storage_outage", value: true });
    await call(settings, "u-ada", { key: "cdn_latency_ms", value: 1200 });
    const j = (await get(incidents, "u-ada")).json;
    expect(check(j, "storage")).toBe("critical");
    expect(check(j, "latency")).toBe("warn");
    expect((await ready.GET()).status).toBe(503);
    await call(settings, "u-ada", { key: "storage_outage", value: false });
    await call(settings, "u-ada", { key: "cdn_latency_ms", value: 0 });
    expect((await ready.GET()).status).toBe(200);
  });

  it("keeps the audit log append-only", async () => {
    const a = (await get(auditRoute, "u-ada")).json.items;
    expect(a.length).toBeGreaterThan(3);
    await expect(pool.query("DELETE FROM audit_log")).rejects.toThrow(/append-only/);
    await expect(pool.query("UPDATE audit_log SET action = 'x'")).rejects.toThrow(/append-only/);
  });
});
