// Builds docs/StreamSphere.postman_collection.json from the OpenAPI document.
import fs from "node:fs";
import { openapi } from "../lib/openapi.ts";

type Param = { name: string; in: string; required?: boolean; schema?: { example?: unknown } };
type Op = { summary: string; tags?: readonly string[]; parameters?: readonly Param[]; requestBody?: unknown };
const examples: Record<string, unknown> = {
  "POST /api/titles": { name: "Tidal Choir", kind: "series", synopsis: "A choir that sings only at low tide.", genre: "music", tags: ["sea", "music"], year: 2026, tier_required: 1 },
  "PATCH /api/titles/{id}": { version: 1, synopsis: "Updated synopsis" },
  "POST /api/titles/{id}/status": { to: "published" },
  "POST /api/titles/{id}/episodes": { season: 1, number: 4, name: "Episode 4" },
  "POST /api/playback/authorize": { episode_id: "t-night-crossing-e3", device_id: "d-mira-tv" },
  "POST /api/playback/{id}/heartbeat": { position_s: 8.5, client_seq: 1797840000000 },
  "POST /api/progress": { session_id: "{{sessionId}}", position_s: 8.5, client_seq: 1797840000000 },
  "POST /api/me/devices": { name: "Kitchen tablet", kind: "tablet" },
  "POST /api/playlists": { name: "Rainy day" },
  "POST /api/playlists/{id}/items": { title_id: "t-last-caravan" },
  "POST /api/playlists/{id}/reorder": { title_ids: ["t-whiteout", "t-the-hollow", "t-undertow"] },
  "POST /api/subscriptions/checkout": { plan_id: "premium", card: "4242424242424242" },
  "POST /api/payments/callback": { event_id: "evt_demo_1", provider_ref: "{{providerRef}}", outcome: "succeeded" },
  "POST /api/support/subscribers/{id}/extend": { days: 7, reason: "Goodwill after outage" },
  "POST /api/support/subscribers/{id}/end-access": { reason: "Chargeback filed" },
  "POST /api/support/payments/{id}/refund": { reason: "Charged twice" },
  "POST /api/admin/settings": { key: "cdn_latency_ms", value: 1200 },
  "POST /api/admin/users/{id}/revoke": { reason: "Account sharing investigation" },
};
const folders = new Map<string, unknown[]>();
for (const [path, ops] of Object.entries(openapi.paths)) {
  for (const [method, op] of Object.entries(ops as Record<string, Op>)) {
    const tag = op.tags?.[0] ?? "Other";
    const key = `${method.toUpperCase()} ${path}`;
    const params = op.parameters ?? [];
    const header = [{ key: "content-type", value: "application/json" }];
    const u = params.find((p) => p.name === "x-demo-user");
    if (u) header.push({ key: "x-demo-user", value: String(u.schema?.example ?? "u-ada") });
    if (params.some((p) => p.name === "Idempotency-Key")) header.push({ key: "Idempotency-Key", value: "{{$guid}}" });
    let raw = path;
    for (const p of params.filter((x) => x.in === "path")) {
      const ex = p.schema?.example;
      raw = raw.replace(`{${p.name}}`, String(ex === "uuid" ? (path.startsWith("/api/playback") ? "{{sessionId}}" : path.startsWith("/api/jobs") ? "{{jobId}}" : "{{thumbnailId}}") : ex ?? ""));
    }
    if (key === "GET /api/stream") raw = "/api/stream?t={{token}}";
    const multipart = key === "POST /api/episodes/{id}/upload";
    folders.set(tag, [...(folders.get(tag) ?? []), {
      name: op.summary,
      request: {
        method: method.toUpperCase(), header: multipart ? header.filter((h) => h.key !== "content-type") : header,
        url: { raw: `{{baseUrl}}${raw}`, host: ["{{baseUrl}}"], path: raw.split("/").filter(Boolean) },
        ...(multipart ? { body: { mode: "formdata", formdata: [{ key: "file", type: "file", src: "media/sample-480p.mp4" }] } } : {}),
        ...(examples[key] ? { body: { mode: "raw", raw: JSON.stringify(examples[key], null, 2) } } : {}),
      },
    }]);
  }
}
const collection = {
  info: { name: "StreamSphere API", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json", description: openapi.info.description },
  variable: [{ key: "baseUrl", value: "http://localhost:3000" }, { key: "sessionId", value: "" }, { key: "token", value: "" }, { key: "jobId", value: "" }, { key: "thumbnailId", value: "" }, { key: "providerRef", value: "" }],
  item: [...folders].map(([name, item]) => ({ name, item })),
};
fs.writeFileSync("docs/StreamSphere.postman_collection.json", JSON.stringify(collection, null, 2) + "\n");
console.log("wrote docs/StreamSphere.postman_collection.json");
