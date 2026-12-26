-- Phase 6 backend migration (D1 / SQLite).
-- Apply once before deploying the Phase 6 Worker:
--   wrangler d1 migrations apply <DB_NAME> --remote
-- The Worker also runs the same schema and indexes through ensureSchema().

-- Client run id for idempotent submissions. Existing rows keep NULL.
ALTER TABLE scores ADD COLUMN run_id TEXT;

-- Ranking and daily reads: best score per player, and per player per country.
CREATE INDEX IF NOT EXISTS idx_scores_date_pid_score
  ON scores(date, pid, score DESC);
CREATE INDEX IF NOT EXISTS idx_scores_date_country_pid_score
  ON scores(date, country, pid, score DESC);

-- Duplicate submission lookup and global uniqueness of a client run id.
CREATE UNIQUE INDEX IF NOT EXISTS idx_scores_run_unique
  ON scores(run_id) WHERE run_id IS NOT NULL;

-- Housekeeping: delete old rate-limit buckets by window.
CREATE INDEX IF NOT EXISTS idx_rate_window
  ON rate(window);

-- Multiplayer country ranking read.
CREATE INDEX IF NOT EXISTS idx_mp_country_stats_rank
  ON mp_country_stats(score_sum DESC, wins DESC);

-- Existing indexes kept for the current queries.
CREATE INDEX IF NOT EXISTS idx_scores_date_country
  ON scores(date, country);
CREATE INDEX IF NOT EXISTS idx_events_day
  ON events(day);

-- Monitoring counters for failed submissions and database errors.
CREATE TABLE IF NOT EXISTS monitoring (
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  code TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  last_ts INTEGER NOT NULL,
  PRIMARY KEY (day, kind, code)
);
