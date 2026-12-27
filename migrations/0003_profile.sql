-- VEIN 2.0 Piece 8 migration: server-side progression profile and analytics events.
-- Apply after 0002_weekly.sql:
--   npx wrangler d1 migrations apply vein-db --remote
-- The Worker also runs the same schema through ensureSchema().

CREATE TABLE IF NOT EXISTS players (
  pid TEXT PRIMARY KEY,
  name TEXT,
  joined TEXT,
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  runs INTEGER NOT NULL DEFAULT 0,
  expeditions INTEGER NOT NULL DEFAULT 0,
  gems INTEGER NOT NULL DEFAULT 0,
  rocks INTEGER NOT NULL DEFAULT 0,
  best_chain INTEGER NOT NULL DEFAULT 0,
  coins_earned INTEGER NOT NULL DEFAULT 0,
  mp_wins INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  missions_claimed INTEGER NOT NULL DEFAULT 0,
  weekly_plays INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  best_depth INTEGER NOT NULL DEFAULT 0,
  best_score INTEGER NOT NULL DEFAULT 0,
  discoveries INTEGER NOT NULL DEFAULT 0,
  achievements INTEGER NOT NULL DEFAULT 0,
  upgrade_levels INTEGER NOT NULL DEFAULT 0,
  weekly_best INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS player_achievements (
  pid TEXT NOT NULL,
  achievement_id TEXT NOT NULL,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY (pid, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_players_updated_at
  ON players(updated_at);

CREATE INDEX IF NOT EXISTS idx_player_achievements_pid
  ON player_achievements(pid);

-- Ensure the events table exists for fresh databases (created by 0001 on normal path).
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,
  day TEXT NOT NULL,
  pid TEXT,
  name TEXT NOT NULL,
  props TEXT,
  country TEXT
);

CREATE INDEX IF NOT EXISTS idx_events_day
  ON events(day);