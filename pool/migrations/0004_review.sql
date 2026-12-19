-- SPDX-License-Identifier: AGPL-3.0-only
-- 18 Dec 2026 review: columns added to tables that already exist. SQLite has no ADD COLUMN IF NOT EXISTS, so this file
-- runs ONCE (tools/pool-deploy records it in `migrations` and saves a copy of the database first). Every new column is
-- nullable with no default, so existing rows are untouched and simply read NULL; nothing is rewritten or deleted.
-- schema.sql deliberately does NOT list these columns: a new database gets them from this file too.
ALTER TABLE audit ADD COLUMN "before" TEXT;        -- the label as it stood before a decision (JSON; 'null' = there was none)
ALTER TABLE audit ADD COLUMN note TEXT;            -- the moderator's own words, up to 300 characters
ALTER TABLE audit ADD COLUMN evidence TEXT;        -- JSON array of the video IDs given as evidence
ALTER TABLE labels ADD COLUMN note TEXT;
ALTER TABLE labels ADD COLUMN decided_by TEXT;     -- who made the decision the label stands on
ALTER TABLE disputes ADD COLUMN ref_hash TEXT;     -- sha256 of the reference code the disputer was given
ALTER TABLE disputes ADD COLUMN reason TEXT;       -- reason code of the outcome
ALTER TABLE disputes ADD COLUMN note TEXT;
ALTER TABLE disputes ADD COLUMN decided_by TEXT;
ALTER TABLE moderators ADD COLUMN suspend_reason TEXT;
ALTER TABLE sessions ADD COLUMN via TEXT;           -- 'password' or 'token': how the owner signed in
ALTER TABLE concerns ADD COLUMN first_ts INTEGER;  -- when this install first reported the subject (ts moves on a re-report)
CREATE INDEX IF NOT EXISTS audit_subject ON audit (id, n);
CREATE INDEX IF NOT EXISTS disputes_ref ON disputes (ref_hash);
CREATE INDEX IF NOT EXISTS disputes_subject ON disputes (type, id);
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0004_review', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
