-- Keep every existing bet_log row. Adds BetUS sync columns and allows a void result.
-- updated_at already exists and is copied forward.

CREATE TABLE bet_log_sync (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  bet_date TEXT NOT NULL,
  bet TEXT NOT NULL DEFAULT '',
  wager REAL NOT NULL DEFAULT 0,
  odds TEXT NOT NULL DEFAULT '-110',
  outcome TEXT NOT NULL DEFAULT 'pending' CHECK (outcome IN ('win', 'loss', 'push', 'pending', 'void')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  external_id TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'betus')),
  sport TEXT,
  bet_type TEXT,
  potential_win REAL,
  net_profit REAL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

INSERT INTO bet_log_sync (
  id, user_id, bet_date, bet, wager, odds, outcome, created_at, updated_at,
  external_id, source, sport, bet_type, potential_win, net_profit
)
SELECT
  id, user_id, bet_date, bet, wager, odds, outcome, created_at, updated_at,
  NULL, 'manual', NULL, NULL, NULL, NULL
FROM bet_log;

DROP TABLE bet_log;

ALTER TABLE bet_log_sync RENAME TO bet_log;

CREATE INDEX IF NOT EXISTS bet_log_user_created_idx
  ON bet_log (user_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS bet_log_external_id_idx
  ON bet_log (external_id)
  WHERE external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS bet_log_date_idx
  ON bet_log (bet_date);

CREATE TABLE IF NOT EXISTS sync_state (
  source TEXT PRIMARY KEY,
  last_synced_at TEXT,
  inserted_count INTEGER NOT NULL DEFAULT 0,
  updated_count INTEGER NOT NULL DEFAULT 0,
  linked_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 0
);

INSERT INTO users (id, email, name)
SELECT 'system-betus', 'betus-sync@benjaminbettin.invalid', 'BetUS Sync'
WHERE NOT EXISTS (
  SELECT 1 FROM users
  WHERE id = 'system-betus' OR lower(email) = lower('betus-sync@benjaminbettin.invalid')
);
