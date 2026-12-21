-- Demo data. All people, titles and payments are made up.
INSERT INTO users (id, name, email, role) VALUES
  ('u-mira', 'Mira Vance', 'mira@streamsphere.test', 'viewer'),
  ('u-theo', 'Theo Grant', 'theo@streamsphere.test', 'viewer'),
  ('u-lena', 'Lena Ortiz', 'lena@streamsphere.test', 'viewer'),
  ('u-nia', 'Nia Okafor', 'nia@streamsphere.test', 'viewer'),
  ('u-elif', 'Elif Demir', 'elif@streamsphere.test', 'editor'),
  ('u-ravi', 'Ravi Menon', 'ravi@streamsphere.test', 'ops'),
  ('u-sam', 'Sam Keller', 'sam@streamsphere.test', 'support'),
  ('u-ada', 'Ada Brooks', 'ada@streamsphere.test', 'admin');

INSERT INTO plans (id, name, tier, max_screens, price_cents) VALUES
  ('basic', 'Basic', 1, 1, 599),
  ('premium', 'Premium', 2, 2, 1299);

INSERT INTO subscriptions (id, user_id, plan_id, status, current_period_start, current_period_end, ended_reason) VALUES
  ('s-mira', 'u-mira', 'premium', 'active', now() - interval '8 days', now() + interval '22 days', NULL),
  ('s-theo', 'u-theo', 'basic', 'active', now() - interval '20 days', now() + interval '10 days', NULL),
  ('s-lena', 'u-lena', 'premium', 'expired', now() - interval '33 days', now() - interval '3 days', 'period ended'),
  ('s-nia', 'u-nia', 'premium', 'active', now() - interval '2 days', now() + interval '28 days', NULL);

INSERT INTO payments (id, user_id, subscription_id, plan_id, kind, amount_cents, status, idempotency_key, provider_ref, created_at) VALUES
  ('p-mira-1', 'u-mira', 's-mira', 'premium', 'charge', 1299, 'succeeded', 'seed-mira-1', 'sbx_seed_mira_1', now() - interval '8 days'),
  ('p-theo-1', 'u-theo', 's-theo', 'basic', 'charge', 599, 'succeeded', 'seed-theo-1', 'sbx_seed_theo_1', now() - interval '20 days'),
  ('p-lena-1', 'u-lena', 's-lena', 'premium', 'charge', 1299, 'succeeded', 'seed-lena-1', 'sbx_seed_lena_1', now() - interval '33 days'),
  ('p-lena-2', 'u-lena', 's-lena', 'premium', 'charge', 1299, 'failed', 'seed-lena-2', 'sbx_seed_lena_2', now() - interval '3 days'),
  ('p-nia-1', 'u-nia', 's-nia', 'premium', 'charge', 1299, 'succeeded', 'seed-nia-1', 'sbx_seed_nia_1', now() - interval '2 days');
UPDATE payments SET failure_reason = 'card_declined', purpose = 'renew' WHERE id = 'p-lena-2';

INSERT INTO titles (id, name, kind, synopsis, genre, tags, year, tier_required, status, color, ink, image, published_at, created_by) VALUES
  ('t-last-caravan', 'The Last Caravan', 'film', 'Three caravans, one desert crossing, and the last trade route still walked on foot.', 'documentary', '{desert,travel,culture}', 2025, 1, 'published', '#f0a35e', '#2b1410', '/posters/t-last-caravan.jpg', now() - interval '30 days', 'u-elif'),
  ('t-night-crossing', 'Night Crossing', 'series', 'A ferry crew keeps one passenger''s secret across six crossings, until the secret starts keeping them.', 'drama', '{sea,mystery}', 2024, 1, 'published', '#3b5bdb', '#f4efe9', '/posters/t-night-crossing.jpg', now() - interval '60 days', 'u-elif'),
  ('t-kite-season', 'Kite Season', 'film', 'Two cousins build a kite big enough to carry a letter over the dunes, in time for the festival.', 'family', '{kids,summer}', 2024, 1, 'published', '#e8d44d', '#121014', '/posters/t-kite-season.jpg', now() - interval '45 days', 'u-elif'),
  ('t-undertow', 'Undertow', 'series', 'A broke harbour master starts moving cargo for the wrong people, and turns out to be very good at it.', 'drama', '{sea,mystery,crime}', 2025, 2, 'published', '#2f9e8f', '#f4efe9', '/posters/t-undertow.jpg', now() - interval '20 days', 'u-elif'),
  ('t-full-service', 'Full Service', 'series', 'Twelve cooks, one inspector somewhere in the dining room, and a Saturday service that cannot go wrong.', 'food', '{cooking,science}', 2023, 1, 'published', '#d9480f', '#f4efe9', '/posters/t-full-service.jpg', now() - interval '90 days', 'u-elif'),
  ('t-the-hollow', 'The Hollow', 'film', 'A botanist finds a tree that should not exist at the edge of her village, and it is growing toward the houses.', 'thriller', '{mystery,science}', 2025, 2, 'published', '#e9e1f2', '#121014', '/posters/t-the-hollow.jpg', now() - interval '12 days', 'u-elif'),
  ('t-whiteout', 'Whiteout', 'film', 'A survey team races a storm across a frozen lake, and not all of them are surveyors.', 'thriller', '{winter,survival}', 2023, 1, 'published', '#a5d8ff', '#121014', '/posters/t-whiteout.jpg', now() - interval '120 days', 'u-elif'),
  ('t-saffron-street', 'Saffron Street', 'film', 'One day inside the oldest spice market on the coast, from the first sack opened to the last price shouted.', 'documentary', '{food,culture,travel}', 2024, 2, 'published', '#c2255c', '#f4efe9', '/posters/t-saffron-street.jpg', now() - interval '40 days', 'u-elif'),
  ('t-pilgrim-road', 'The Pilgrim Road', 'film', 'A grandmother walks the pilgrim route she first took at sixteen.', 'documentary', '{travel,family}', 2022, 1, 'published', '#5c940d', '#f4efe9', '/posters/t-pilgrim-road.jpg', now() - interval '200 days', 'u-elif'),
  ('t-static', 'Static', 'series', 'A pirate radio station broadcasts from a different town each week, one step ahead of the regulator.', 'music', '{music,travel}', 2025, 2, 'published', '#f08c00', '#121014', '/posters/t-static.jpg', now() - interval '15 days', 'u-elif'),
  ('t-dark-sky', 'Dark Sky', 'film', 'Astronomers chase a comet from the driest, darkest place on earth.', 'documentary', '{science,desert}', 2024, 1, 'published', '#364fc7', '#f4efe9', '/posters/t-dark-sky.jpg', now() - interval '70 days', 'u-elif'),
  ('t-beacon', 'Beacon', 'series', 'A lighthouse keeper''s daughter runs the town''s pirate radio station from the lamp room.', 'drama', '{sea,music}', 2026, 2, 'review', '#1d3bd1', '#f4efe9', '/posters/t-beacon.jpg', NULL, 'u-elif'),
  ('t-the-orchard', 'The Orchard', 'film', 'An orchard keeper records the sounds of one apple season.', 'documentary', '{nature,music}', 2026, 1, 'draft', '#7a9a3a', '#f4efe9', '/posters/t-the-orchard.jpg', NULL, 'u-elif');

INSERT INTO episodes (id, title_id, season, number, name)
SELECT t.id || '-e' || n, t.id, 1, n, CASE WHEN t.kind = 'film' THEN 'Feature' ELSE 'Episode ' || n END
FROM titles t
CROSS JOIN LATERAL generate_series(1, CASE t.id
  WHEN 't-night-crossing' THEN 3 WHEN 't-undertow' THEN 4 WHEN 't-full-service' THEN 3
  WHEN 't-static' THEN 2 WHEN 't-beacon' THEN 3 ELSE 1 END) n;

-- The three test clips ship with the app; their bytes are read from media/.
INSERT INTO objects (key, mime, size_bytes) VALUES
  ('bundled/sample-720p.mp4', 'video/mp4', 197311),
  ('bundled/sample-480p.mp4', 'video/mp4', 168015),
  ('bundled/sample-360p.mp4', 'video/mp4', 145317);

-- Every episode except Beacon ep 3 and The Orchard has a ready asset.
INSERT INTO assets (id, episode_id, object_key, filename, mime, size_bytes, sha256, status, duration_s, width, height, created_by, created_at)
SELECT 'a-' || e.id, e.id, 'bundled/sample-720p.mp4', regexp_replace(e.title_id, '^t-', '') || '-' || e.number || '.mp4', 'video/mp4', 197311,
       'seed-' || e.id, 'ready', 20, 1280, 720, 'u-elif', now() - interval '30 days'
FROM episodes e WHERE e.id NOT IN ('t-beacon-e3', 't-the-orchard-e1');

INSERT INTO renditions (asset_id, profile, width, height, bitrate_kbps, object_key)
SELECT a.id, p.profile, p.w, p.h, p.kbps, 'bundled/sample-' || p.profile || '.mp4'
FROM assets a CROSS JOIN (VALUES ('720p', 1280, 720, 78), ('480p', 854, 480, 66), ('360p', 640, 360, 58)) p(profile, w, h, kbps);

-- Beacon ep 3: uploaded, two renditions done, the 480p transcode ran out of retries.
INSERT INTO assets (id, episode_id, object_key, filename, mime, size_bytes, sha256, status, duration_s, width, height, error, created_by, created_at)
VALUES ('a-t-beacon-e3', 't-beacon-e3', 'bundled/sample-720p.mp4', 'beacon-3.mp4', 'video/mp4', 197311, 'seed-beacon-3',
        'failed', 20, 1280, 720, 'transcode 480p: transcoder timed out after 30 s', 'u-elif', now() - interval '2 hours');
INSERT INTO renditions (asset_id, profile, width, height, bitrate_kbps, object_key) VALUES
  ('a-t-beacon-e3', '720p', 1280, 720, 78, 'bundled/sample-720p.mp4'),
  ('a-t-beacon-e3', '360p', 640, 360, 58, 'bundled/sample-360p.mp4');
INSERT INTO jobs (asset_id, kind, profile, idempotency_key, state, attempts, last_error, created_at, updated_at, finished_at) VALUES
  ('a-t-beacon-e3', 'probe', NULL, 'a-t-beacon-e3:probe', 'done', 1, NULL, now() - interval '2 hours', now() - interval '2 hours', now() - interval '2 hours'),
  ('a-t-beacon-e3', 'transcode', '720p', 'a-t-beacon-e3:transcode:720p', 'done', 1, NULL, now() - interval '2 hours', now() - interval '110 minutes', now() - interval '110 minutes'),
  ('a-t-beacon-e3', 'transcode', '360p', 'a-t-beacon-e3:transcode:360p', 'done', 2, 'worker restarted mid-job', now() - interval '2 hours', now() - interval '100 minutes', now() - interval '100 minutes'),
  ('a-t-beacon-e3', 'transcode', '480p', 'a-t-beacon-e3:transcode:480p', 'dead', 3, 'transcoder timed out after 30 s', now() - interval '2 hours', now() - interval '90 minutes', now() - interval '90 minutes'),
  ('a-t-beacon-e3', 'thumbnail', NULL, 'a-t-beacon-e3:thumbnail', 'done', 1, NULL, now() - interval '2 hours', now() - interval '105 minutes', now() - interval '105 minutes');

INSERT INTO failed_uploads (episode_id, user_id, filename, reason, at) VALUES
  ('t-the-orchard-e1', 'u-elif', 'orchard-final.mov', 'Only MP4 video is accepted', now() - interval '1 day');

INSERT INTO devices (id, user_id, name, kind) VALUES
  ('d-mira-tv', 'u-mira', 'Living room TV', 'tv'),
  ('d-mira-phone', 'u-mira', 'Mira''s phone', 'phone'),
  ('d-mira-laptop', 'u-mira', 'Work laptop', 'laptop'),
  ('d-theo-laptop', 'u-theo', 'Theo''s laptop', 'laptop'),
  ('d-theo-phone', 'u-theo', 'Theo''s phone', 'phone'),
  ('d-lena-tablet', 'u-lena', 'Lena''s tablet', 'tablet'),
  ('d-nia-phone', 'u-nia', 'Nia''s phone', 'phone'),
  ('d-nia-laptop', 'u-nia', 'Nia''s laptop', 'laptop');

INSERT INTO watch_progress (user_id, episode_id, position_s, duration_s, completed, client_seq, device_id, updated_at) VALUES
  ('u-mira', 't-last-caravan-e1', 7, 20, false, 40, 'd-mira-tv', now() - interval '3 hours'),
  ('u-mira', 't-night-crossing-e3', 12.4, 20, false, 22, 'd-mira-phone', now() - interval '1 day'),
  ('u-mira', 't-night-crossing-e1', 20, 20, true, 31, 'd-mira-tv', now() - interval '5 days'),
  ('u-mira', 't-night-crossing-e2', 20, 20, true, 30, 'd-mira-tv', now() - interval '4 days'),
  ('u-mira', 't-undertow-e2', 17.6, 20, false, 18, 'd-mira-tv', now() - interval '2 days'),
  ('u-mira', 't-full-service-e2', 9, 20, false, 12, 'd-mira-laptop', now() - interval '3 days'),
  ('u-mira', 't-the-hollow-e1', 2, 20, false, 5, 'd-mira-laptop', now() - interval '6 days'),
  ('u-theo', 't-kite-season-e1', 4, 20, false, 8, 'd-theo-laptop', now() - interval '1 day'),
  ('u-theo', 't-whiteout-e1', 20, 20, true, 25, 'd-theo-laptop', now() - interval '4 days'),
  ('u-lena', 't-saffron-street-e1', 11, 20, false, 14, 'd-lena-tablet', now() - interval '5 days');

-- A week of past plays so analytics and the "popular" shelf have something to show.
INSERT INTO playback_sessions (user_id, device_id, episode_id, rendition_id, jti, status, started_at, last_heartbeat, token_expires_at, ended_at, ended_reason)
SELECT u.user_id, u.device_id, e.id, r.id, 'seed-' || u.user_id || '-' || e.id || '-' || g,
       'ended', now() - (g || ' hours')::interval, now() - (g || ' hours')::interval + interval '18 minutes',
       now() - (g || ' hours')::interval + interval '5 minutes', now() - (g || ' hours')::interval + interval '20 minutes', 'stopped'
FROM generate_series(2, 166, 3) g
JOIN LATERAL (SELECT * FROM (VALUES ('u-mira', 'd-mira-tv'), ('u-theo', 'd-theo-laptop'), ('u-lena', 'd-lena-tablet')) v(user_id, device_id) OFFSET g % 3 LIMIT 1) u ON true
JOIN LATERAL (SELECT ep.id FROM episodes ep JOIN titles t ON t.id = ep.title_id
              WHERE t.status = 'published' ORDER BY (abs(hashtext(ep.id || g::text)) % 20 + CASE t.id WHEN 't-night-crossing' THEN -3 WHEN 't-last-caravan' THEN -5 WHEN 't-undertow' THEN -3 ELSE 0 END), ep.id LIMIT 1) e ON true
JOIN renditions r ON r.asset_id = 'a-' || e.id AND r.profile = '720p'
WHERE abs(hashtext('p' || g::text)) % 10 < 6;

INSERT INTO playback_denials (user_id, episode_id, reason, at) VALUES
  ('u-lena', 't-saffron-street-e1', 'subscription_inactive', now() - interval '2 days'),
  ('u-lena', 't-saffron-street-e1', 'token_replay', now() - interval '2 days'),
  ('u-theo', 't-undertow-e1', 'plan_tier', now() - interval '3 days'),
  ('u-mira', 't-undertow-e2', 'screen_limit', now() - interval '1 day');

INSERT INTO playlists (id, user_id, name) VALUES ('pl-mira-weekend', 'u-mira', 'Weekend watch'), ('pl-mira-docs', 'u-mira', 'Documentaries');
INSERT INTO playlist_items (playlist_id, title_id, position) VALUES
  ('pl-mira-weekend', 't-the-hollow', 0), ('pl-mira-weekend', 't-undertow', 1), ('pl-mira-weekend', 't-whiteout', 2),
  ('pl-mira-docs', 't-saffron-street', 0), ('pl-mira-docs', 't-dark-sky', 1);

INSERT INTO notifications (user_id, to_email, kind, subject, body, status, attempts, created_at, sent_at) VALUES
  ('u-nia', 'nia@streamsphere.test', 'subscription_started', 'Welcome to StreamSphere Premium', 'Your Premium plan is active.', 'sent', 1, now() - interval '2 days', now() - interval '2 days'),
  ('u-lena', 'lena@streamsphere.test', 'payment_failed', 'We could not renew your plan', 'Your card was declined, so Premium has ended.', 'sent', 1, now() - interval '3 days', now() - interval '3 days');

INSERT INTO settings (key, value) VALUES
  ('storage_outage', 'false'), ('transcoder_outage', 'false'), ('email_outage', 'false'), ('cdn_latency_ms', '0');

INSERT INTO audit_log (entity, entity_id, action, actor, detail, at) VALUES
  ('title', 't-the-hollow', 'status:review->published', 'u-elif', '{}', now() - interval '12 days'),
  ('title', 't-beacon', 'status:draft->review', 'u-elif', '{}', now() - interval '3 hours'),
  ('asset', 'a-t-beacon-e3', 'uploaded', 'u-elif', '{"episode": "t-beacon-e3"}', now() - interval '2 hours'),
  ('subscription', 's-lena', 'expired', NULL, '{"reason": "renewal payment declined"}', now() - interval '3 days');
