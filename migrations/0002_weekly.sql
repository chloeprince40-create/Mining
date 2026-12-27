-- VEIN 2.0 Piece 6 migration: weekly challenge scores (D1 / SQLite).
-- Apply once before deploying the Worker that serves /api/weekly and
-- /api/weekly/submit:
--   npx wrangler d1 migrations apply vein-db --remote
-- The Worker also runs the same schema and indexes through ensureSchema().

-- One best verified score per player per weekly period.
CREATE TABLE IF NOT EXISTS weekly_scores (
  period TEXT NOT NULL,
  pid TEXT NOT NULL,
  country TEXT,
  moves TEXT NOT NULL,
  pulls TEXT,
  score INTEGER NOT NULL,
  depth INTEGER NOT NULL,
  longest INTEGER NOT NULL,
  submitted_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  run_id TEXT,
  PRIMARY KEY (period, pid)
);

-- Top entries for a period: highest score first, ties to the earlier submission.
CREATE INDEX IF NOT EXISTS idx_weekly_period_rank
  ON weekly_scores(period, score DESC, submitted_at ASC, pid ASC);

-- Duplicate submission lookup and global uniqueness of a client run id.
CREATE UNIQUE INDEX IF NOT EXISTS idx_weekly_run_unique
  ON weekly_scores(run_id) WHERE run_id IS NOT NULL;
