import { beforeAll, describe, expect, it } from "vitest";
import * as lists from "@/app/api/playlists/route";
import * as one from "@/app/api/playlists/[id]/route";
import * as items from "@/app/api/playlists/[id]/items/route";
import * as item from "@/app/api/playlists/[id]/items/[titleId]/route";
import * as reorder from "@/app/api/playlists/[id]/reorder/route";
import { call, ctx, req, resetDb } from "./helpers";

const show = async (id: string, user = "u-mira") => {
  const r = await one.GET(req("GET", "/x", user), ctx({ id }) as never);
  return { status: r.status, json: await r.json() };
};

describe("playlists", () => {
  beforeAll(resetDb);

  it("creates playlists and rejects duplicates and staff", async () => {
    const r = await call(lists, "u-theo", { name: "Later" });
    expect(r.status).toBe(201);
    expect((await call(lists, "u-theo", { name: "Later" })).json.error.code).toBe("playlist_exists");
    expect((await call(lists, "u-theo", { name: "" })).status).toBe(400);
    expect((await call(lists, "u-elif", { name: "x" })).status).toBe(403);
  });

  it("adds items in order, blocks duplicates and unpublished titles", async () => {
    expect((await call(items, "u-mira", { title_id: "t-last-caravan" }, { id: "pl-mira-weekend" })).json.position).toBe(3);
    expect((await call(items, "u-mira", { title_id: "t-last-caravan" }, { id: "pl-mira-weekend" })).json.error.code).toBe("already_in_playlist");
    expect((await call(items, "u-mira", { title_id: "t-beacon" }, { id: "pl-mira-weekend" })).status).toBe(404);
  });

  it("keeps other people out", async () => {
    expect((await show("pl-mira-weekend", "u-theo")).status).toBe(404);
    expect((await call(items, "u-theo", { title_id: "t-whiteout" }, { id: "pl-mira-weekend" })).status).toBe(404);
  });

  it("reorders and removes with compact positions", async () => {
    const order = ["t-last-caravan", "t-whiteout", "t-the-hollow", "t-undertow"];
    expect((await call(reorder, "u-mira", { title_ids: order }, { id: "pl-mira-weekend" })).status).toBe(200);
    expect((await show("pl-mira-weekend")).json.items.map((i: { id: string }) => i.id)).toEqual(order);
    expect((await call(reorder, "u-mira", { title_ids: order.slice(1) }, { id: "pl-mira-weekend" })).status).toBe(422);
    const del = await item.DELETE(req("DELETE", "/x", "u-mira"), ctx({ id: "pl-mira-weekend", titleId: "t-whiteout" }) as never);
    expect(del.status).toBe(200);
    const after = (await show("pl-mira-weekend")).json.items;
    expect(after.map((i: { position: number }) => i.position)).toEqual([0, 1, 2]);
  });

  it("shows locked titles for a lower plan", async () => {
    const p = await call(lists, "u-theo", { name: "Mixed" });
    await call(items, "u-theo", { title_id: "t-undertow" }, { id: p.json.id });
    expect((await show(p.json.id, "u-theo")).json.items[0].locked).toBe(true);
  });
});
