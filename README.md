# StreamSphere

**Live:** https://streamsphere-alpha.vercel.app

Video streaming with playback entitlements and subscriptions. Viewers browse the catalog, watch on their devices, keep playlists and manage their plan. Editors upload video and publish titles. Media ops run the transcoding queue. Support handles subscribers, and admins watch analytics, incident checks and the audit trail.

## Stack

- Next.js (App Router, TypeScript, Tailwind CSS): the UI and the REST API in route handlers
- PostgreSQL (Neon) through `pg` with plain SQL; `zod` validates every request body and query
- Vitest for the tests

## Run it locally

```bash
npm install
cp .env.example .env.local      # set DATABASE_URL and PLAYBACK_SECRET
npm run db:setup                # creates the schema and loads the demo data
npm run dev                     # http://localhost:3000
```

`npm run db:setup` can be run again at any time to reset the demo data.

## Demo accounts

Open `/login` and pick a person. No password: the chosen user is kept in the browser and sent as the `x-demo-user` header.

| Account | Role | Starts with |
|---|---|---|
| Mira Vance | Viewer | Premium (2 screens), part-way through several shows, two playlists |
| Theo Grant | Viewer | Basic (1 screen): Premium titles are locked |
| Lena Ortiz | Viewer | Plan expired 3 days ago after a declined renewal |
| Nia Okafor | Viewer | New on Premium with no watch history |
| Elif Demir | Editor | Catalog, uploads and publishing; *Beacon* waits in review |
| Ravi Menon | Media ops | Transcoding queue with one dead job |
| Sam Keller | Support | Subscriber lookup, extend, refund, end access |
| Ada Brooks | Administrator | Analytics, incident checks, failure drills, kill switch, audit |

Test cards for checkout: `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined, `4000 0000 0000 0119` times out and is settled later by the provider callback.

## A walk through the main journey

1. **Mira** (Home) resumes *The Last Caravan* where she left off. The player asks the server for a signed link, sends a heartbeat every 15 s and saves progress on pause.
2. She starts a second device, which is fine on Premium. A third device is refused with "screen limit". Stopping one frees the screen.
3. **Theo** opens a Premium title and is told to upgrade. In Account he upgrades with a test card and pays only the difference for the days left.
4. **Lena** tries to watch and is refused because her plan isn't active. She renews in Account and can watch again. A link issued before her plan lapsed stays dead.
5. **Elif** (Studio) creates a title, uploads an MP4 per episode and watches each one move through probe → transcode → thumbnail. She can only publish once every episode has a ready video.
6. **Ravi** (Media ops) sees the dead 480p job on *Beacon*, retries it and runs the due jobs. The asset turns ready.
7. **Sam** (Subscribers) looks up Lena, sees the declined renewal and the refused plays, and extends her plan or refunds a payment. Every action needs a reason and is audited.
8. **Ada** (Overview) sees plays, completion and job failure rates, revenue and the incident checks. She can switch on a storage, transcoder or email outage, or add CDN latency, and watch the checks react. The kill switch revokes a viewer's open sessions.

## How the rules are enforced

- **Signed playback links.** `POST /api/playback/authorize` checks, in order: a live plan (`active` and not past its period end), the plan tier against the title's tier, a published title and a ready video. It returns a stream URL with an HMAC-SHA256 token that lives 5 minutes and is bound to the user, session and rendition.
- **Every stream request is re-checked.** `/api/stream` verifies the signature and expiry, then checks in the database that the session is still active, that the token id is the session's current one, and that the plan is still live. An old link stops working as soon as the plan ends, is cancelled, or the session is revoked, and renewing does not bring it back. Refusals are written to `playback_denials` with the reason.
- **Screen limits.** Authorize locks the subscription row (`FOR UPDATE`), expires sessions with no heartbeat for over 2 minutes, then counts open sessions against the plan's screens. Starting again on the same device replaces that device's session instead of taking a second screen.
- **Progress sync.** Each update carries `client_seq` (the client's clock in ms), and an update older than the stored one is ignored, so a late request from another device cannot rewind progress. An episode counts as finished at 95%.
- **Retry-safe processing.** An upload is checked for type, size (4 MB) and MP4 signature, and its sha256 stops the same file being added twice to an episode. Jobs (probe, transcode 720p/480p/360p, thumbnail) have a unique idempotency key `asset:kind:profile`, so enqueueing twice makes one job. Workers claim jobs with `FOR UPDATE SKIP LOCKED` and a 60 s lease. An expired lease is picked up again, and a worker only completes a job if its attempt number still matches. Failures back off (2, 4, 8 s). After 3 attempts the job is dead and ops get an email, and a broken file fails at once. Rendition rows are upserts, so a re-run changes nothing.
- **Metadata extraction.** `lib/media/mp4.ts` reads the MP4 box tree (`moov/mvhd` for duration, `trak/tkhd` for picture size). `npm run bench:probe` checks it against the bundled clips and times it.
- **Title workflow.** A trigger allows draft → review → published → archived (and back to draft). Publishing needs a ready video for every episode. Edits carry a version number, so two editors can't overwrite each other.
- **Payments.** Each checkout carries an `Idempotency-Key`, and checkouts run one at a time per user. Provider callbacks are deduplicated by event id. Upgrades are pro-rated by day, and switching down is free. A sweep expires plans past their period end and revokes their sessions.
- **Who can do what.** Routes check the role and, for playlists and sessions, ownership in SQL.
- **Audit.** State changes are written to `audit_log`, which a trigger keeps append-only.
- **Errors.** One shape everywhere, `{ error: { code, message, details? }, requestId }`, with an `x-request-id` header and a structured JSON log line per request. Requests slower than 1.5 s are written to `request_log`.

## Integrations (sandbox)

- **Object storage and CDN:** uploads are stored in Postgres (`objects`). The stream route serves byte ranges like a CDN edge. Seeded titles use the clips bundled in `media/`.
- **Transcoder:** renditions point at the source file with each profile's size and bitrate. The admin "transcoder outage" switch makes transcode jobs fail and retry.
- **Payments:** card charges, refunds and provider callbacks, chosen by test card.
- **Email:** an outbox with retries (`/api/notifications/dispatch`).

Title artwork is in `public/posters/` (photos from Wikimedia Commons; sources, authors and licences in [`public/posters/CREDITS.md`](public/posters/CREDITS.md)). A title without an image, such as one an editor has just created, gets generated colour art.

## Recommendations and analytics

- **Recommendations** (`lib/recommend.ts`): score = 2 × genre affinity + tag affinity + 0.3 · ln(1 + plays in the last 7 days). Affinity comes from what the viewer watched, weighted by how far they got. Finished and locked titles are skipped. New viewers get the most played titles of the week.
- **Analytics** (`/api/admin/analytics`): plays per day, completion rate, refused plays by reason, job failure and retry counts, top titles, subscribers by plan and net revenue.
- **Incident checks** (`/api/admin/incidents`): failed transcoding, playback interruptions (sessions stuck open), entitlement mismatches (open sessions without a live plan), latency from the request log, media storage, and payments and email.
- **Health:** `GET /api/health` (process) and `GET /api/ready` (database and storage).

## API

- OpenAPI 3.1: `GET /api/openapi` (source in `lib/openapi.ts`)
- Postman collection: `docs/StreamSphere.postman_collection.json` (rebuild with `npm run docs:api`)

Example:

```bash
curl "localhost:3000/api/titles?genre=documentary&q=salt"
curl -X POST localhost:3000/api/playback/authorize -H 'x-demo-user: u-mira' -H 'content-type: application/json' \
  -d '{"episode_id": "t-last-caravan-e1", "device_id": "d-mira-tv"}'
curl -r 0-1023 -o /dev/null -w '%{http_code}\n' "localhost:3000<stream_url from the response>"
```

## Tests

```bash
npm test
```

The tests run against the database in `DATABASE_URL` and reset it before each file. They cover:

| File | Covers |
|---|---|
| `tests/catalog.test.ts` | Search, filters and pagination, plan locks, staff-only drafts, the status workflow, publishing needs ready video, stale edits |
| `tests/media.test.ts` | MP4 probing, upload validation and duplicates, the job pipeline, idempotent enqueue and re-runs, retries to dead and recovery, corrupt files, a transcoder outage |
| `tests/playback.test.ts` | Plan and tier checks, byte ranges, screen limits under concurrent starts, the expired-plan link replay, stopped/expired/tampered links, heartbeats and renewal, progress sync, storage outage |
| `tests/playlists.test.ts` | Create, add, reorder, remove, ownership |
| `tests/billing.test.ts` | Idempotent renewal, declined cards, pro-rated upgrades, slow payments settled once by callback, cancel, sweep, support actions, email retries |
| `tests/recommend.test.ts` | Ranking maths on fixed input, the new-viewer fallback, speed on a large catalog, home feeds, locked titles |
| `tests/ops.test.ts` | Analytics access, the seeded incidents, storage outage and latency drills, the append-only audit log |
| `tests/openapi.test.ts` | Every route and method is in the spec |

## Project layout

```
app/                 pages (one folder per screen) and app/api route handlers
components/          shell, dialogs and small UI pieces
lib/                 business logic: entitlements, playback, tokens, jobs, media, billing, recommend, ops, sandbox
media/               bundled sample clips (720p, 480p, 360p)
db/schema.sql        tables, constraints, triggers, indexes
db/seed.sql          demo data (dates relative to today)
scripts/             db setup, probe benchmark, Postman export
tests/               vitest suites
```
