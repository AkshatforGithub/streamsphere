-- StreamSphere schema. Re-runnable: drops and recreates everything.
DROP SCHEMA IF EXISTS public CASCADE;
CREATE SCHEMA public;

CREATE TABLE users (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  role text NOT NULL CHECK (role IN ('viewer', 'editor', 'ops', 'support', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE plans (
  id text PRIMARY KEY,
  name text NOT NULL,
  tier int NOT NULL CHECK (tier > 0),
  max_screens int NOT NULL CHECK (max_screens > 0),
  price_cents int NOT NULL CHECK (price_cents >= 0)
);

CREATE TABLE subscriptions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id text NOT NULL REFERENCES users(id),
  plan_id text NOT NULL REFERENCES plans(id),
  status text NOT NULL CHECK (status IN ('pending', 'active', 'expired', 'cancelled')),
  current_period_start timestamptz,
  current_period_end timestamptz,
  ended_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'active' OR current_period_end IS NOT NULL)
);
-- One live (pending or active) subscription per user.
CREATE UNIQUE INDEX one_live_subscription ON subscriptions (user_id) WHERE status IN ('pending', 'active');

CREATE TABLE titles (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('film', 'series')),
  synopsis text NOT NULL DEFAULT '',
  genre text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  year int NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  tier_required int NOT NULL DEFAULT 1 CHECK (tier_required > 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'review', 'published', 'archived')),
  color text NOT NULL DEFAULT '#3b5bdb',
  ink text NOT NULL DEFAULT '#f4efe9',
  image text,  -- artwork path, e.g. /posters/<id>.jpg; titles without one use the colour art
  version int NOT NULL DEFAULT 1,
  published_at timestamptz,
  created_by text REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX titles_catalog ON titles (status, genre, name);

-- Title workflow: only these status moves are allowed.
CREATE FUNCTION title_status_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT (
       (OLD.status = 'draft' AND NEW.status = 'review')
    OR (OLD.status = 'review' AND NEW.status IN ('draft', 'published'))
    OR (OLD.status = 'published' AND NEW.status = 'archived')
    OR (OLD.status = 'archived' AND NEW.status = 'draft')) THEN
    RAISE EXCEPTION 'title status cannot go from % to %', OLD.status, NEW.status USING ERRCODE = 'check_violation', CONSTRAINT = 'title_status_flow';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER title_status_flow BEFORE UPDATE ON titles FOR EACH ROW EXECUTE FUNCTION title_status_guard();

CREATE TABLE episodes (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  title_id text NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  season int NOT NULL DEFAULT 1 CHECK (season > 0),
  number int NOT NULL CHECK (number > 0),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT one_episode_number UNIQUE (title_id, season, number)
);

-- Sandbox object storage. Keys under bundled/ are served from the repo's media folder.
CREATE TABLE objects (
  key text PRIMARY KEY,
  mime text NOT NULL,
  size_bytes int NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 4194304),
  bytes bytea,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE assets (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  episode_id text NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  object_key text NOT NULL REFERENCES objects(key),
  filename text NOT NULL,
  mime text NOT NULL,
  size_bytes int NOT NULL,
  sha256 text NOT NULL,
  status text NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'processing', 'ready', 'failed')),
  duration_s numeric(10, 3),
  width int,
  height int,
  error text,
  created_by text REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duplicate_upload UNIQUE (episode_id, sha256)
);
CREATE INDEX assets_episode ON assets (episode_id, created_at DESC);

CREATE TABLE failed_uploads (
  id bigserial PRIMARY KEY,
  episode_id text,
  user_id text,
  filename text,
  reason text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE renditions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  asset_id text NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  profile text NOT NULL CHECK (profile IN ('720p', '480p', '360p')),
  width int NOT NULL,
  height int NOT NULL,
  bitrate_kbps int NOT NULL,
  object_key text NOT NULL REFERENCES objects(key),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT one_rendition_per_profile UNIQUE (asset_id, profile)
);

CREATE TABLE thumbnails (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  asset_id text NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  at_s int NOT NULL,
  svg text NOT NULL,
  CONSTRAINT one_thumb_per_second UNIQUE (asset_id, at_s)
);

CREATE TABLE jobs (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  asset_id text NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('probe', 'transcode', 'thumbnail')),
  profile text,
  idempotency_key text NOT NULL,
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'done', 'dead')),
  attempts int NOT NULL DEFAULT 0,
  max_attempts int NOT NULL DEFAULT 3,
  run_after timestamptz NOT NULL DEFAULT now(),
  locked_until timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT one_job_per_key UNIQUE (idempotency_key)
);
CREATE INDEX jobs_due ON jobs (run_after) WHERE state IN ('queued', 'running');

CREATE TABLE devices (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id text NOT NULL REFERENCES users(id),
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('tv', 'phone', 'laptop', 'tablet')),
  CONSTRAINT one_device_name UNIQUE (user_id, name)
);

CREATE TABLE playback_sessions (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id text NOT NULL REFERENCES users(id),
  device_id text NOT NULL REFERENCES devices(id),
  episode_id text NOT NULL REFERENCES episodes(id),
  rendition_id text NOT NULL REFERENCES renditions(id),
  jti text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended', 'expired', 'revoked')),
  started_at timestamptz NOT NULL DEFAULT now(),
  last_heartbeat timestamptz NOT NULL DEFAULT now(),
  token_expires_at timestamptz NOT NULL,
  ended_at timestamptz,
  ended_reason text
);
CREATE INDEX sessions_active ON playback_sessions (user_id) WHERE status = 'active';
CREATE INDEX sessions_started ON playback_sessions (started_at);

CREATE TABLE playback_denials (
  id bigserial PRIMARY KEY,
  user_id text,
  episode_id text,
  reason text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX denials_at ON playback_denials (at);

CREATE TABLE watch_progress (
  user_id text NOT NULL REFERENCES users(id),
  episode_id text NOT NULL REFERENCES episodes(id) ON DELETE CASCADE,
  position_s numeric(10, 3) NOT NULL CHECK (position_s >= 0),
  duration_s numeric(10, 3) NOT NULL CHECK (duration_s > 0),
  completed boolean NOT NULL DEFAULT false,
  client_seq bigint NOT NULL,
  device_id text REFERENCES devices(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, episode_id)
);
CREATE INDEX progress_recent ON watch_progress (user_id, updated_at DESC);

CREATE TABLE playlists (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id text NOT NULL REFERENCES users(id),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT playlist_name_taken UNIQUE (user_id, name)
);

CREATE TABLE playlist_items (
  playlist_id text NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  title_id text NOT NULL REFERENCES titles(id) ON DELETE CASCADE,
  position int NOT NULL CHECK (position >= 0),
  added_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT already_in_playlist PRIMARY KEY (playlist_id, title_id),
  CONSTRAINT one_item_per_position UNIQUE (playlist_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE payments (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id text NOT NULL REFERENCES users(id),
  subscription_id text REFERENCES subscriptions(id),
  plan_id text NOT NULL REFERENCES plans(id),
  kind text NOT NULL CHECK (kind IN ('charge', 'refund')),
  purpose text NOT NULL DEFAULT 'new' CHECK (purpose IN ('new', 'renew', 'change', 'refund')),
  amount_cents int NOT NULL CHECK (amount_cents >= 0),
  status text NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'refunded')),
  idempotency_key text NOT NULL,
  provider_ref text NOT NULL UNIQUE,
  refund_of text REFERENCES payments(id),
  failure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT one_payment_per_key UNIQUE (user_id, idempotency_key),
  CONSTRAINT one_refund_per_charge UNIQUE (refund_of)
);

CREATE TABLE payment_events (
  event_id text PRIMARY KEY,
  provider_ref text NOT NULL,
  outcome text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notifications (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  user_id text REFERENCES users(id),
  to_email text NOT NULL,
  kind text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
  attempts int NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz
);

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE request_log (
  id bigserial PRIMARY KEY,
  method text NOT NULL,
  path text NOT NULL,
  status int NOT NULL,
  ms int NOT NULL,
  request_id text NOT NULL,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX request_log_at ON request_log (at);

CREATE TABLE audit_log (
  id bigserial PRIMARY KEY,
  entity text NOT NULL,
  entity_id text NOT NULL,
  action text NOT NULL,
  actor text,
  detail jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION audit_append_only() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit log is append-only' USING ERRCODE = 'insufficient_privilege';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER audit_no_change BEFORE UPDATE OR DELETE ON audit_log FOR EACH ROW EXECUTE FUNCTION audit_append_only();
