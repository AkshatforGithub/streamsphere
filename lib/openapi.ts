/** OpenAPI 3.1 description of the StreamSphere API. Served at /api/openapi. */
const err = { $ref: "#/components/responses/Error" };
const user = (example: string) => ({ name: "x-demo-user", in: "header", required: true, schema: { type: "string", example }, description: "Demo user id: u-mira, u-theo, u-lena, u-nia (viewers), u-elif (editor), u-ravi (media ops), u-sam (support), u-ada (admin)" });
const optUser = { ...user("u-mira"), required: false };
const idem = { name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", minLength: 8 }, description: "Retrying with the same key returns the first result instead of charging again." };
const path = (name: string, what: string, example: string) => ({ name, in: "path", required: true, schema: { type: "string", example }, description: `${what} id` });
const id = (what: string, example: string) => path("id", what, example);
const q = (name: string, schema: object, description?: string) => ({ name, in: "query", required: false, schema, ...(description ? { description } : {}) });
const ok = (description: string, schema: object = { type: "object" }) => ({ description, content: { "application/json": { schema } } });
const body = (schema: object) => ({ required: true, content: { "application/json": { schema } } });
const obj = (required: string[], properties: Record<string, object>) => ({ type: "object", required, properties });
const str = { type: "string" };
const int = { type: "integer" };
const num = { type: "number" };
const reason = { type: "string", minLength: 3, maxLength: 200 };
const profile = { type: "string", enum: ["720p", "480p", "360p"] };

export const openapi = {
  openapi: "3.1.0",
  info: {
    title: "StreamSphere API",
    version: "1.0.0",
    description:
      "Catalog, uploads, media processing, playback authorization, watch progress, playlists, subscriptions and operations. " +
      "Errors share one shape: `{ error: { code, message, details? }, requestId }` and every response carries `x-request-id`. " +
      "Identity is the `x-demo-user` header. Playback: authorize → stream URL with a 5-minute signed token → heartbeats every 15 s. " +
      "Each stream request re-checks the session and the subscription, so an old link stops working as soon as access ends.",
  },
  servers: [{ url: "/" }],
  tags: [{ name: "Catalog" }, { name: "Media" }, { name: "Playback" }, { name: "Viewer" }, { name: "Playlists" }, { name: "Subscriptions" }, { name: "Support" }, { name: "Operations" }],
  paths: {
    "/api/titles": {
      get: {
        tags: ["Catalog"], summary: "Browse and search the catalog",
        description: "Viewers see published titles; staff see every status. `locked` is true when the title needs a higher plan than the caller has.",
        parameters: [optUser, q("q", str, "Matches name, synopsis or a tag"), q("genre", { type: "string", enum: ["documentary", "drama", "family", "thriller", "food", "music"] }), q("status", { type: "string", enum: ["draft", "review", "published", "archived"] }, "Staff only"), q("page", { type: "integer", minimum: 1 }), q("limit", { type: "integer", maximum: 50 })],
        responses: { 200: ok("Page of titles"), 400: err },
      },
      post: { tags: ["Catalog"], summary: "Create a draft title (editor); a film gets its feature episode", parameters: [user("u-elif")], requestBody: body(obj(["name", "kind", "genre", "year"], { name: str, kind: { type: "string", enum: ["film", "series"] }, synopsis: str, genre: str, tags: { type: "array", items: str }, year: int, tier_required: { type: "integer", enum: [1, 2] }, color: str, ink: str })), responses: { 201: ok("Title id"), 400: err, 403: err } },
    },
    "/api/titles/{id}": {
      get: { tags: ["Catalog"], summary: "Title with episodes, asset status and the caller's progress", parameters: [optUser, id("Title", "t-night-ferry")], responses: { 200: ok("Title"), 404: err } },
      patch: { tags: ["Catalog"], summary: "Edit metadata with optimistic locking", parameters: [user("u-elif"), id("Title", "t-harbour-lights")], requestBody: body(obj(["version"], { version: int, name: str, synopsis: str, tags: { type: "array", items: str }, tier_required: int })), responses: { 200: ok("New version"), 409: ok("stale_version") } },
    },
    "/api/titles/{id}/status": { post: { tags: ["Catalog"], summary: "Move through draft → review → published → archived; publishing needs a ready video for every episode", parameters: [user("u-elif"), id("Title", "t-harbour-lights")], requestBody: body(obj(["to"], { to: { type: "string", enum: ["draft", "review", "published", "archived"] } })), responses: { 200: ok("Status"), 409: ok("invalid_transition"), 422: ok("assets_not_ready, no_episodes") } } },
    "/api/titles/{id}/episodes": { post: { tags: ["Catalog"], summary: "Add an episode to a series", parameters: [user("u-elif"), id("Title", "t-harbour-lights")], requestBody: body(obj(["number", "name"], { season: int, number: int, name: str })), responses: { 201: ok("Episode"), 409: ok("episode_exists"), 422: ok("film_has_one_episode") } } },
    "/api/episodes/{id}/upload": {
      post: {
        tags: ["Media"], summary: "Upload an MP4 (≤4 MB) for an episode",
        description: "Checks the type, the MP4 header and the size, and records rejected uploads. A byte-identical re-upload returns the existing asset (200). Otherwise the file is stored and a probe job is queued in one transaction; processing starts right after the response.",
        parameters: [user("u-elif"), id("Episode", "t-quiet-orchard-e1")],
        requestBody: { required: true, content: { "multipart/form-data": { schema: obj(["file"], { file: { type: "string", format: "binary" } }) } } },
        responses: { 201: ok("Asset queued"), 200: ok("Duplicate upload"), 403: err, 404: err, 413: err, 415: err },
      },
    },
    "/api/assets": { get: { tags: ["Media"], summary: "Assets with renditions and dead-job counts, plus recent rejected uploads", parameters: [user("u-ravi"), q("status", { type: "string", enum: ["uploaded", "processing", "ready", "failed"] })], responses: { 200: ok("Assets") } } },
    "/api/assets/{id}": { get: { tags: ["Media"], summary: "Asset with probe results, renditions, jobs and thumbnails", parameters: [user("u-ravi"), id("Asset", "a-t-harbour-lights-e3")], responses: { 200: ok("Asset"), 404: err } } },
    "/api/jobs": { get: { tags: ["Media"], summary: "Processing jobs (probe, transcode, thumbnail)", parameters: [user("u-ravi"), q("state", { type: "string", enum: ["queued", "running", "done", "dead"] })], responses: { 200: ok("Jobs") } } },
    "/api/jobs/run": { post: { tags: ["Media"], summary: "Run due jobs now", description: "Claims jobs with FOR UPDATE SKIP LOCKED and a 60 s lease. Failures back off 2^attempts seconds; after 3 attempts, or at once for a corrupt file, a job is dead and ops are emailed.", parameters: [user("u-ravi")], responses: { 200: ok("Counts", obj([], { done: int, retry: int, dead: int })) } } },
    "/api/jobs/{id}/retry": { post: { tags: ["Media"], summary: "Requeue a dead job", parameters: [user("u-ravi"), id("Job", "uuid")], responses: { 200: ok("Queued"), 409: ok("job_not_dead") } } },
    "/api/thumbnails/{id}": { get: { tags: ["Media"], summary: "Thumbnail image (SVG)", parameters: [id("Thumbnail", "uuid")], responses: { 200: { description: "image/svg+xml" }, 404: err } } },
    "/api/playback/authorize": {
      post: {
        tags: ["Playback"], summary: "Start playback on a device",
        description: "Checks, in order: a live plan, the plan tier, the title is published, a ready video. Then, under a lock on the subscription row, it closes stale sessions and counts screens. Returns a stream URL with a 5-minute HMAC token and where to resume.",
        parameters: [user("u-mira")], requestBody: body(obj(["episode_id", "device_id"], { episode_id: str, device_id: str, profile })),
        responses: { 201: ok("Session and stream URL"), 403: ok("subscription_inactive, plan_tier"), 404: err, 409: ok("screen_limit, not_ready") },
      },
    },
    "/api/stream": { get: { tags: ["Playback"], summary: "Sandbox CDN: serve the rendition with byte ranges", description: "Verifies the token signature and expiry, then re-checks the session and subscription on every request.", parameters: [q("t", str, "Token from authorize"), { name: "Range", in: "header", required: false, schema: { type: "string", example: "bytes=0-1023" } }], responses: { 200: { description: "video/mp4" }, 206: { description: "Partial content" }, 403: ok("invalid_token, token_expired, token_replay, session_ended, subscription_inactive"), 416: { description: "Bad range" }, 503: ok("storage_unavailable") } } },
    "/api/playback/{id}/heartbeat": { post: { tags: ["Playback"], summary: "Keep the session alive (every 15 s); renews the token when it is close to expiry and can carry progress", parameters: [user("u-mira"), id("Session", "uuid")], requestBody: body(obj([], { position_s: num, client_seq: int })), responses: { 200: ok("Alive"), 403: ok("session_ended, subscription_inactive"), 404: err } } },
    "/api/playback/{id}/stop": { post: { tags: ["Playback"], summary: "End the session and free the screen", parameters: [user("u-mira"), id("Session", "uuid")], responses: { 200: ok("Stopped"), 404: err } } },
    "/api/progress": { post: { tags: ["Playback"], summary: "Save watch progress", description: "client_seq is the client clock in ms; an update older than the stored one is ignored (applied: false). Finished at 95%.", parameters: [user("u-mira")], requestBody: body(obj(["session_id", "position_s", "client_seq"], { session_id: str, position_s: num, client_seq: int })), responses: { 200: ok("Progress", obj([], { applied: { type: "boolean" }, position_s: num, completed: { type: "boolean" } })), 404: err } } },
    "/api/home": { get: { tags: ["Viewer"], summary: "Viewer home: hero, continue watching, recommendations", parameters: [user("u-mira")], responses: { 200: ok("Home") } } },
    "/api/recommendations": { get: { tags: ["Viewer"], summary: "Personal ranking from watch history; popular titles for new viewers", parameters: [user("u-nia")], responses: { 200: ok("Ranked titles", obj([], { strategy: { type: "string", enum: ["personal", "popular"] }, items: { type: "array" } })) } } },
    "/api/me/devices": {
      get: { tags: ["Viewer"], summary: "Your devices and which are playing now", parameters: [user("u-mira")], responses: { 200: ok("Devices") } },
      post: { tags: ["Viewer"], summary: "Register a device", parameters: [user("u-mira")], requestBody: body(obj(["name", "kind"], { name: str, kind: { type: "string", enum: ["tv", "phone", "laptop", "tablet"] } })), responses: { 201: ok("Device"), 409: ok("device_exists") } },
    },
    "/api/me/subscription": { get: { tags: ["Subscriptions"], summary: "Your plan, open sessions, payments and the plan list", parameters: [user("u-theo")], responses: { 200: ok("Account") } } },
    "/api/playlists": {
      get: { tags: ["Playlists"], summary: "Your playlists", parameters: [user("u-mira")], responses: { 200: ok("Playlists") } },
      post: { tags: ["Playlists"], summary: "Create a playlist", parameters: [user("u-mira")], requestBody: body(obj(["name"], { name: str })), responses: { 201: ok("Playlist"), 409: ok("playlist_exists") } },
    },
    "/api/playlists/{id}": {
      get: { tags: ["Playlists"], summary: "Playlist items in order (only the owner)", parameters: [user("u-mira"), id("Playlist", "pl-mira-weekend")], responses: { 200: ok("Playlist"), 404: err } },
      delete: { tags: ["Playlists"], summary: "Delete a playlist", parameters: [user("u-mira"), id("Playlist", "pl-mira-docs")], responses: { 200: ok("Deleted"), 404: err } },
    },
    "/api/playlists/{id}/items": { post: { tags: ["Playlists"], summary: "Add a published title at the end", parameters: [user("u-mira"), id("Playlist", "pl-mira-weekend")], requestBody: body(obj(["title_id"], { title_id: str })), responses: { 201: ok("Item"), 409: ok("already_in_playlist") } } },
    "/api/playlists/{id}/items/{titleId}": { delete: { tags: ["Playlists"], summary: "Remove a title; positions close up", parameters: [user("u-mira"), id("Playlist", "pl-mira-weekend"), path("titleId", "Title", "t-ice-line")], responses: { 200: ok("Removed"), 404: err } } },
    "/api/playlists/{id}/reorder": { post: { tags: ["Playlists"], summary: "Set the order (must list every title once)", parameters: [user("u-mira"), id("Playlist", "pl-mira-weekend")], requestBody: body(obj(["title_ids"], { title_ids: { type: "array", items: str } })), responses: { 200: ok("Reordered"), 422: ok("order_mismatch") } } },
    "/api/subscriptions/checkout": {
      post: {
        tags: ["Subscriptions"], summary: "Subscribe, renew or change plan with a sandbox card",
        description: "Test cards: 4242424242424242 succeeds, 4000000000000002 is declined, 4000000000000119 times out (settled later by the callback). Upgrades charge the difference for the days left; downgrades are free and close open sessions.",
        parameters: [user("u-lena"), idem], requestBody: body(obj(["plan_id", "card"], { plan_id: { type: "string", enum: ["basic", "premium"] }, card: str })),
        responses: { 201: ok("Payment"), 200: ok("Replayed"), 400: err, 409: ok("payment_pending") },
      },
    },
    "/api/subscriptions/cancel": { post: { tags: ["Subscriptions"], summary: "Cancel now; open sessions are revoked", parameters: [user("u-mira")], responses: { 200: ok("Cancelled"), 422: ok("no_active_plan") } } },
    "/api/payments/callback": { post: { tags: ["Subscriptions"], summary: "Sandbox provider callback; each event id is handled once", requestBody: body(obj(["event_id", "provider_ref", "outcome"], { event_id: str, provider_ref: str, outcome: { type: "string", enum: ["succeeded", "failed"] }, reason: str })), responses: { 200: ok("Result", obj([], { duplicate: { type: "boolean" }, status: str })), 404: err } } },
    "/api/support/subscribers": { get: { tags: ["Support"], summary: "Find subscribers by name or email", parameters: [user("u-sam"), q("q", str)], responses: { 200: ok("Subscribers") } } },
    "/api/support/subscribers/{id}": { get: { tags: ["Support"], summary: "Subscriber with plans, payments, sessions and recent denials", parameters: [user("u-sam"), id("User", "u-lena")], responses: { 200: ok("Subscriber"), 404: err } } },
    "/api/support/subscribers/{id}/extend": { post: { tags: ["Support"], summary: "Add 1–30 days (also revives a lapsed plan)", parameters: [user("u-sam"), id("User", "u-lena")], requestBody: body(obj(["days", "reason"], { days: int, reason })), responses: { 200: ok("Plan"), 409: ok("subscription_exists"), 422: ok("no_plan") } } },
    "/api/support/subscribers/{id}/end-access": { post: { tags: ["Support"], summary: "End a plan now and revoke sessions", parameters: [user("u-sam"), id("User", "u-mira")], requestBody: body(obj(["reason"], { reason })), responses: { 200: ok("Ended"), 422: ok("no_active_plan") } } },
    "/api/support/payments/{id}/refund": { post: { tags: ["Support"], summary: "Refund a successful charge once", parameters: [user("u-sam"), id("Payment", "p-mira-1")], requestBody: body(obj(["reason"], { reason })), responses: { 200: ok("Refund"), 409: ok("already_refunded"), 422: ok("not_refundable") } } },
    "/api/ops/sweep": { post: { tags: ["Operations"], summary: "Expire finished plans, fail payments with no callback after 15 min, close idle sessions", parameters: [user("u-ravi")], responses: { 200: ok("Counts") } } },
    "/api/notifications": { get: { tags: ["Operations"], summary: "Email outbox", parameters: [user("u-ravi")], responses: { 200: ok("Emails") } } },
    "/api/notifications/dispatch": { post: { tags: ["Operations"], summary: "Send queued emails through the sandbox mailer (3 tries each)", parameters: [user("u-ravi")], responses: { 200: ok("Counts") } } },
    "/api/admin/analytics": { get: { tags: ["Operations"], summary: "Plays by day, completion, denials by reason, job failure rate, top titles, subscribers, revenue", parameters: [user("u-ada")], responses: { 200: ok("Analytics") } } },
    "/api/admin/incidents": { get: { tags: ["Operations"], summary: "Incident checks: transcoding, playback, entitlements, latency, storage, billing", parameters: [user("u-ada")], responses: { 200: ok("Checks") } } },
    "/api/admin/settings": {
      get: { tags: ["Operations"], summary: "Failure simulation switches", parameters: [user("u-ada")], responses: { 200: ok("Settings") } },
      post: { tags: ["Operations"], summary: "Flip a switch: storage_outage, transcoder_outage, email_outage, cdn_latency_ms", parameters: [user("u-ada")], requestBody: body(obj(["key", "value"], { key: { type: "string", enum: ["storage_outage", "transcoder_outage", "email_outage", "cdn_latency_ms"] }, value: {} })), responses: { 200: ok("Settings"), 400: err } },
    },
    "/api/admin/users/{id}/revoke": { post: { tags: ["Operations"], summary: "Kill switch: revoke every open session of a user", parameters: [user("u-ada"), id("User", "u-theo")], requestBody: body(obj(["reason"], { reason })), responses: { 200: ok("Count"), 404: err } } },
    "/api/admin/audit": { get: { tags: ["Operations"], summary: "Append-only audit log", parameters: [user("u-ada")], responses: { 200: ok("Entries") } } },
    "/api/health": { get: { tags: ["Operations"], summary: "Liveness", responses: { 200: ok("Up") } } },
    "/api/ready": { get: { tags: ["Operations"], summary: "Readiness: database and media storage", responses: { 200: ok("Ready"), 503: ok("Degraded") } } },
    "/api/openapi": { get: { tags: ["Operations"], summary: "This document", responses: { 200: ok("OpenAPI 3.1") } } },
  },
  components: {
    responses: {
      Error: ok("Error", obj([], { error: obj([], { code: str, message: str, details: {} }), requestId: str })),
    },
  },
} as const;
