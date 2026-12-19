-- SPDX-License-Identifier: AGPL-3.0-only
-- Runs after the new Worker is live: picks up anything the old one wrote since 0002, then drops its tables.
CREATE TABLE IF NOT EXISTS reports (
  user_hash TEXT NOT NULL, channel TEXT NOT NULL, category TEXT NOT NULL, vote INTEGER NOT NULL,
  ip_hash TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (user_hash, channel));
CREATE TABLE IF NOT EXISTS decisions (channel TEXT PRIMARY KEY, decision TEXT NOT NULL, category TEXT, ts INTEGER NOT NULL);
INSERT OR IGNORE INTO concerns (user_hash, type, id, category, vote, ip_hash, ts)
  SELECT user_hash, 'channel', channel, category, vote, ip_hash, ts FROM reports;
INSERT OR IGNORE INTO labels (type, id, state, category, ts)
  SELECT 'channel', channel, CASE decision WHEN 'approve' THEN 'published' ELSE 'rejected' END, category, ts FROM decisions;
DROP TABLE reports;
DROP TABLE decisions;
INSERT OR IGNORE INTO migrations (name, ts) VALUES ('0003_drop_v1', CAST(strftime('%s', 'now') AS INTEGER) * 1000);
