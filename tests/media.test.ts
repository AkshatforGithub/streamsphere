import fs from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import * as upload from "@/app/api/episodes/[id]/upload/route";
import * as retry from "@/app/api/jobs/[id]/retry/route";
import { pool, q, q1 } from "@/lib/db";
import { enqueue, runDue } from "@/lib/jobs";
import { probeMp4 } from "@/lib/media/mp4";
import { setSetting } from "@/lib/settings";
import { ctx, req, resetDb } from "./helpers";

const clip = fs.readFileSync("media/sample-480p.mp4");

function send(episode: string, user: string, bytes: Buffer | string, name = "clip.mp4", type = "video/mp4") {
  const fd = new FormData();
  fd.set("file", new File([typeof bytes === "string" ? bytes : new Uint8Array(bytes)], name, { type }));
  const r = new Request("http://test/x", { method: "POST", headers: { "x-demo-user": user }, body: fd });
  return upload.POST(r, ctx({ id: episode }) as never);
}

// after() needs a request scope; in tests the jobs are run directly instead.
const runAll = async (assetId: string) => {
  for (let i = 0; i < 6; i++) {
    await pool.query("UPDATE jobs SET run_after = now() WHERE asset_id = $1 AND state = 'queued'", [assetId]);
    await runDue({ assetId });
  }
};

describe("media pipeline", () => {
  beforeAll(resetDb);

  it("probes the bundled clips", () => {
    const p = probeMp4(clip);
    expect(p).toMatchObject({ width: 854, height: 480 });
    expect(p.duration_s).toBeCloseTo(20, 0);
    expect(() => probeMp4(Buffer.from("not a video at all"))).toThrow(/ftyp/);
  });

  it("rejects bad uploads and records them", async () => {
    expect((await send("t-quiet-orchard-e1", "u-mira", clip)).status).toBe(403);
    const wrong = await send("t-quiet-orchard-e1", "u-elif", "hello", "notes.txt", "text/plain");
    expect(wrong.status).toBe(415);
    const fake = await send("t-quiet-orchard-e1", "u-elif", "x".repeat(64), "fake.mp4");
    expect(fake.status).toBe(415);
    expect((await send("nope", "u-elif", clip)).status).toBe(404);
    const n = await q1<{ n: number }>("SELECT count(*)::int AS n FROM failed_uploads WHERE user_id = 'u-elif' AND at > now() - interval '1 minute'");
    expect(n!.n).toBe(2);
  });

  it("uploads, probes, transcodes and thumbnails; a re-upload is a no-op", async () => {
    const r = await send("t-quiet-orchard-e1", "u-elif", clip, "orchard.mp4");
    expect(r.status).toBe(201);
    const { asset } = await r.json();
    await runAll(asset.id);
    const a = await q1("SELECT status, width, height, duration_s::float AS d FROM assets WHERE id = $1", [asset.id]);
    expect(a).toMatchObject({ status: "ready", width: 854, height: 480 });
    const rs = await q("SELECT profile FROM renditions WHERE asset_id = $1 ORDER BY profile", [asset.id]);
    expect(rs.map((x) => x.profile)).toEqual(["360p", "480p"]);
    expect((await q("SELECT 1 FROM thumbnails WHERE asset_id = $1", [asset.id])).length).toBe(4);
    const again = await send("t-quiet-orchard-e1", "u-elif", clip, "orchard-copy.mp4");
    expect(again.status).toBe(200);
    expect((await again.json()).duplicate).toBe(true);
  });

  it("does not duplicate a job enqueued twice, or a rendition from a re-run", async () => {
    const asset = await q1<{ id: string }>("SELECT id FROM assets WHERE episode_id = 't-quiet-orchard-e1'");
    const a = await enqueue(pool, asset!.id, "transcode", "480p");
    expect(a.created).toBe(false);
    // Simulate a worker that died mid-job: the lease runs out and another run picks it up.
    await pool.query("UPDATE jobs SET state = 'running', locked_until = now() - interval '1 second' WHERE idempotency_key = $1", [a.key]);
    await runDue({ assetId: asset!.id });
    const rows = await q("SELECT 1 FROM renditions WHERE asset_id = $1 AND profile = '480p'", [asset!.id]);
    expect(rows.length).toBe(1);
    const j = await q1("SELECT state, attempts FROM jobs WHERE idempotency_key = $1", [a.key]);
    expect(j).toMatchObject({ state: "done", attempts: 2 });
  });

  it("retries a failing transcode with backoff, then marks it dead, and ops can recover it", async () => {
    const r = await send("t-harbour-lights-e3", "u-elif", clip, "fail-transcode.mp4");
    const { asset } = await r.json();
    await runAll(asset.id);
    const dead = await q("SELECT id, attempts, last_error FROM jobs WHERE asset_id = $1 AND state = 'dead'", [asset.id]);
    expect(dead.length).toBe(2);
    expect(dead[0].attempts).toBe(3);
    expect((await q1("SELECT status FROM assets WHERE id = $1", [asset.id]))!.status).toBe("failed");
    expect((await q1<{ n: number }>("SELECT count(*)::int AS n FROM notifications WHERE kind = 'job_dead'"))!.n).toBeGreaterThan(0);
    await pool.query("UPDATE assets SET filename = 'fixed.mp4' WHERE id = $1", [asset.id]);
    for (const d of dead) {
      const res = await retry.POST(req("POST", "/x", "u-ravi"), ctx({ id: d.id }) as never);
      expect(res.status).toBe(200);
    }
    expect((await retry.POST(req("POST", "/x", "u-ravi"), ctx({ id: dead[0].id }) as never)).status).toBe(409);
    await runAll(asset.id);
    expect((await q1("SELECT status FROM assets WHERE id = $1", [asset.id]))!.status).toBe("ready");
  });

  it("a corrupt file fails the probe once without blind retries", async () => {
    const broken = Buffer.concat([clip.subarray(0, 40), Buffer.alloc(200)]);
    const { asset } = await (await send("t-harbour-lights-e2", "u-elif", broken, "broken.mp4")).json();
    await runAll(asset.id);
    const j = await q1("SELECT state, attempts FROM jobs WHERE asset_id = $1 AND kind = 'probe'", [asset.id]);
    expect(j).toMatchObject({ state: "dead", attempts: 1 });
  });

  it("an outage in the transcoder keeps jobs queued for retry", async () => {
    await setSetting("transcoder_outage", true);
    const { asset } = await (await send("t-harbour-lights-e1", "u-elif", fs.readFileSync("media/sample-360p.mp4"), "e1-v2.mp4")).json();
    await runDue({ assetId: asset.id });
    const j = await q1("SELECT state, last_error FROM jobs WHERE asset_id = $1 AND kind = 'transcode'", [asset.id]);
    expect(j!.state).toBe("queued");
    expect(j!.last_error).toMatch(/unavailable/);
    await setSetting("transcoder_outage", false);
  });
});
