-- Round 2 of the December 2026 review. Applied once by tools/pool-deploy (recorded in `migrations`); every column is
-- nullable with no default, so existing rows are untouched and read NULL. Not safe to run twice (SQLite has no
-- "ADD COLUMN IF NOT EXISTS"), which is why it is a migration and not part of schema.sql.
ALTER TABLE concerns ADD COLUMN net_hash TEXT;      -- a coarser household hash (IPv6 /48; an IPv4 address as it is) on new reports; older rows count by ip_hash
ALTER TABLE login_fails ADD COLUMN name_hash TEXT;  -- sha256 of the moderator name tried (NULL for the owner): one row per try now
ALTER TABLE login_fails ADD COLUMN net_hash TEXT;   -- the coarser network of the try
ALTER TABLE login_fails ADD COLUMN slow INTEGER;    -- 1 when the try was let in on the slow path
ALTER TABLE moderators ADD COLUMN contact TEXT;     -- what the applicant gave, kept so a pause can be explained; owner only
ALTER TABLE applications ADD COLUMN adult INTEGER;  -- 1 when the applicant confirmed being 18 or over
CREATE INDEX IF NOT EXISTS login_fails_ts ON login_fails (ts);
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0005_round2', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
