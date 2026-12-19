-- SPDX-License-Identifier: AGPL-3.0-only
-- Copies the first version's tables (reports, decisions) into the v2 tables made by schema.sql. Copy only, so the
-- Worker still running keeps working; migrations/after/ drops them once the new Worker is live.
CREATE TABLE IF NOT EXISTS reports (
  user_hash TEXT NOT NULL, channel TEXT NOT NULL, category TEXT NOT NULL, vote INTEGER NOT NULL,
  ip_hash TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (user_hash, channel));
CREATE TABLE IF NOT EXISTS decisions (channel TEXT PRIMARY KEY, decision TEXT NOT NULL, category TEXT, ts INTEGER NOT NULL);
INSERT OR IGNORE INTO concerns (user_hash, type, id, category, vote, ip_hash, ts)
  SELECT user_hash, 'channel', channel, category, vote, ip_hash, ts FROM reports;
INSERT OR IGNORE INTO labels (type, id, state, category, ts)
  SELECT 'channel', channel, CASE decision WHEN 'approve' THEN 'published' ELSE 'rejected' END, category, ts FROM decisions;
INSERT INTO audit (ts, actor, action, type, id, category, reason)
  SELECT ts, 'migration', decision, 'channel', channel, category, 'carried over from the first version' FROM decisions;
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0002_subjects', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
