import { beforeAll, describe, expect, it } from "vitest";
import * as homeRoute from "@/app/api/home/route";
import * as recs from "@/app/api/recommendations/route";
import { rank, type Candidate } from "@/lib/recommend";
import { ctx, req, resetDb } from "./helpers";

const c = (id: string, genre: string, tags: string[], plays_7d = 0): Candidate => ({ id, name: id, genre, tags, plays_7d });
const get = async (mod: { GET: (r: Request, c: never) => Promise<Response> }, user: string) => {
  const r = await mod.GET(req("GET", "/x", user), ctx({}) as never);
  return { status: r.status, json: await r.json() };
};

describe("ranking", () => {
  const cands = [c("sea-drama", "drama", ["sea"], 1), c("desert-doc", "documentary", ["desert"], 9), c("kids", "family", ["kids"], 3), c("seen", "drama", ["sea"])];

  it("ranks by genre and tag affinity and skips started titles", () => {
    const r = rank([{ title_id: "seen", genre: "drama", tags: ["sea"], watched: 1, finished: true }], cands);
    expect(r.strategy).toBe("personal");
    expect(r.items[0].id).toBe("sea-drama");
    expect(r.items[0].reason).toBe("More drama");
    expect(r.items.find((i) => i.id === "seen")).toBeUndefined();
  });

  it("falls back to popularity for a new viewer", () => {
    const r = rank([], cands, 2);
    expect(r).toMatchObject({ strategy: "popular" });
    expect(r.items.map((i) => i.id)).toEqual(["desert-doc", "kids"]);
  });

  it("is fast enough for a large catalog", () => {
    const big = Array.from({ length: 5000 }, (_, i) => c(`t${i}`, ["drama", "food", "music"][i % 3], [`tag${i % 40}`], i % 50));
    const t0 = performance.now();
    rank([{ title_id: "t1", genre: "food", tags: ["tag1"], watched: 0.5, finished: false }], big);
    expect(performance.now() - t0).toBeLessThan(100);
  });
});

describe("home feed", () => {
  beforeAll(resetDb);

  it("gives Mira personal picks and her latest show to resume", async () => {
    const r = await get(homeRoute, "u-mira");
    expect(r.json.hero).toMatchObject({ mode: "resume", title_id: "t-last-caravan" });
    expect(r.json.continue_watching.map((x: { title_id: string }) => x.title_id)).not.toContain("t-whiteout");
    expect(r.json.recommendations.strategy).toBe("personal");
  });

  it("gives Nia, with no history, the popular fallback", async () => {
    const r = await get(recs, "u-nia");
    expect(r.json.strategy).toBe("popular");
    expect(r.json.items.length).toBeGreaterThan(3);
  });

  it("marks titles above Theo's plan as locked, and keeps staff out", async () => {
    const r = await get(recs, "u-theo");
    expect(r.json.items.find((i: { id: string }) => i.id === "t-undertow").locked).toBe(true);
    expect((await get(homeRoute, "u-elif")).status).toBe(403);
  });
});
