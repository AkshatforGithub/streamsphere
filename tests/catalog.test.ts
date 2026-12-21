import { beforeAll, describe, expect, it } from "vitest";
import * as titles from "@/app/api/titles/route";
import * as title from "@/app/api/titles/[id]/route";
import * as status from "@/app/api/titles/[id]/status/route";
import * as episodes from "@/app/api/titles/[id]/episodes/route";
import { ctx, req, resetDb } from "./helpers";

const get = async (path: string, user?: string) => {
  const r = await titles.GET(req("GET", path, user), ctx({}) as never);
  return { status: r.status, json: await r.json() };
};

describe("catalog", () => {
  beforeAll(resetDb);

  it("lists only published titles to viewers, with locks for the plan tier", async () => {
    const theo = await get("/api/titles", "u-theo");
    expect(theo.status).toBe(200);
    expect(theo.json.items.every((t: { status: string }) => t.status === "published")).toBe(true);
    const lowTide = theo.json.items.find((t: { id: string }) => t.id === "t-low-tide");
    expect(lowTide.locked).toBe(true);
    const mira = await get("/api/titles", "u-mira");
    expect(mira.json.items.find((t: { id: string }) => t.id === "t-low-tide").locked).toBe(false);
  });

  it("searches and filters by genre with pagination", async () => {
    const r = await get("/api/titles?q=desert&limit=1", "u-mira");
    expect(r.json.total).toBe(2);
    expect(r.json.items).toHaveLength(1);
    const g = await get("/api/titles?genre=thriller");
    expect(g.json.items.map((t: { id: string }) => t.id).sort()).toEqual(["t-glasshouse", "t-ice-line"]);
    expect((await get("/api/titles?genre=horror")).status).toBe(400);
  });

  it("hides drafts from viewers but shows them to staff", async () => {
    const r = await title.GET(req("GET", "/x", "u-mira"), ctx({ id: "t-harbour-lights" }) as never);
    expect(r.status).toBe(404);
    const s = await title.GET(req("GET", "/x", "u-elif"), ctx({ id: "t-harbour-lights" }) as never);
    const j = await s.json();
    expect(j.episodes).toHaveLength(3);
    expect(j.episodes[2].asset_status).toBe("processing");
  });

  it("only editors create titles; films get a feature episode", async () => {
    const body = { name: "Test Film", kind: "film", genre: "drama", year: 2026 };
    expect((await titles.POST(req("POST", "/x", "u-mira", body), ctx({}) as never)).status).toBe(403);
    expect((await titles.POST(req("POST", "/x", "u-elif", { ...body, year: 1800 }), ctx({}) as never)).status).toBe(400);
    const r = await titles.POST(req("POST", "/x", "u-elif", body), ctx({}) as never);
    expect(r.status).toBe(201);
    const { id } = await r.json();
    const d = await (await title.GET(req("GET", "/x", "u-elif"), ctx({ id }) as never)).json();
    expect(d.episodes).toHaveLength(1);
    const ep = await episodes.POST(req("POST", "/x", "u-elif", { number: 2, name: "Two" }), ctx({ id }) as never);
    expect(ep.status).toBe(422);
  });

  it("rejects stale edits", async () => {
    const a = await title.PATCH(req("PATCH", "/x", "u-elif", { name: "Harbour Lights", version: 1 }), ctx({ id: "t-harbour-lights" }) as never);
    expect(a.status).toBe(200);
    const b = await title.PATCH(req("PATCH", "/x", "u-elif", { name: "Harbour Lights!", version: 1 }), ctx({ id: "t-harbour-lights" }) as never);
    expect(b.status).toBe(409);
    expect((await b.json()).error.code).toBe("stale_version");
  });

  it("blocks publishing until every episode has a ready asset, and enforces the status flow", async () => {
    const p = await status.POST(req("POST", "/x", "u-elif", { to: "published" }), ctx({ id: "t-harbour-lights" }) as never);
    expect(p.status).toBe(422);
    expect((await p.json()).error.code).toBe("assets_not_ready");
    const skip = await status.POST(req("POST", "/x", "u-elif", { to: "published" }), ctx({ id: "t-quiet-orchard" }) as never);
    expect(skip.status).toBe(409);
    const ok = await status.POST(req("POST", "/x", "u-elif", { to: "archived" }), ctx({ id: "t-ice-line" }) as never);
    expect(ok.status).toBe(200);
  });
});
