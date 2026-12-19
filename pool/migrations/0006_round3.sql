-- Round 3 of the December 2026 review. Applied once by tools/pool-deploy (recorded in `migrations`), after 0005.
-- The indexes come first and can be made again; the two columns are nullable with no default, so existing rows are
-- untouched and read NULL. The ALTERs are not safe to run twice (SQLite has no "ADD COLUMN IF NOT EXISTS"), which is
-- why this is a migration and not part of schema.sql.
CREATE INDEX IF NOT EXISTS login_fails_net ON login_fails (net_hash, ts);    -- the count of tries by allocation reads its own rows only
CREATE INDEX IF NOT EXISTS login_fails_name ON login_fails (name_hash, ts);  -- and so does the count by moderator name
ALTER TABLE word_hits ADD COLUMN net_hash TEXT;    -- the coarser household hash (as concerns.net_hash) on new word reports
ALTER TABLE moderators ADD COLUMN adult INTEGER;   -- 1 when the application this account came from confirmed 18 or over
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0006_round3', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
