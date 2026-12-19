-- SPDX-License-Identifier: AGPL-3.0-only
-- GuardianSupportBlock database (v2). Safe to run again: every statement is IF NOT EXISTS.
-- A database made by the first version is carried over by migrations/0002_subjects.sql (tools/pool-deploy does it).
-- Columns added later are NOT listed here: migrations/0004_review.sql adds them, once, to old and new databases alike
-- (audit: before, note, evidence; labels: note, decided_by; disputes: ref_hash, reason, note, decided_by;
-- moderators: suspend_reason; concerns: first_ts); 0005_round2.sql (concerns.net_hash; login_fails: name_hash, net_hash,
-- slow; moderators.contact; applications.adult); 0006_round3.sql (word_hits.net_hash; moderators.adult; the indexes
-- login_fails_net (net_hash, ts) and login_fails_name (name_hash, ts), which need 0005's columns and so cannot be made here).
CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY, ts INTEGER NOT NULL);
-- One row per (install, subject). A subject is a channel or a video.
CREATE TABLE IF NOT EXISTS concerns (
  user_hash TEXT NOT NULL,      -- sha256 of the install's private random ID
  type      TEXT NOT NULL,      -- 'channel' or 'video'
  id        TEXT NOT NULL,      -- UC... channel ID, or 11-character video ID
  category  TEXT NOT NULL,      -- one of the fixed categories
  vote      INTEGER NOT NULL,   -- 1 = should be blocked, -1 = should not be
  ip_hash   TEXT NOT NULL,      -- sha256(ip + secret salt): only to stop one household voting many times
  client    TEXT,               -- name and version of the app that sent it
  version   TEXT,
  ts        INTEGER NOT NULL,
  PRIMARY KEY (user_hash, type, id)
);
CREATE INDEX IF NOT EXISTS concerns_subject ON concerns (type, id);
-- The videos an install named as evidence for a channel report.
CREATE TABLE IF NOT EXISTS concern_videos (
  user_hash TEXT NOT NULL,
  channel   TEXT NOT NULL,
  video     TEXT NOT NULL,
  ts        INTEGER NOT NULL,
  PRIMARY KEY (user_hash, channel, video)
);
CREATE INDEX IF NOT EXISTS concern_videos_channel ON concern_videos (channel);
-- A video a family's own blocked word hid, sent only if that family opted in: its own kind of report. It carries no
-- word, no profile and no category, so it never counts as a vote and can never publish anything by itself; it only
-- puts the video in front of the moderator, who picks a category or lets it go.
CREATE TABLE IF NOT EXISTS word_hits (
  user_hash TEXT NOT NULL,
  video     TEXT NOT NULL,
  ip_hash   TEXT NOT NULL,
  ts        INTEGER NOT NULL,
  PRIMARY KEY (user_hash, video)
);
CREATE INDEX IF NOT EXISTS word_hits_video ON word_hits (video);
-- A moderator's say. 'published' is in the list; 'rejected' is never published; 'removed' was published once.
-- removed_ts is the tombstone: set when a published label is taken down.
CREATE TABLE IF NOT EXISTS labels (
  type       TEXT NOT NULL,
  id         TEXT NOT NULL,
  state      TEXT NOT NULL,
  category   TEXT,
  evidence   TEXT NOT NULL DEFAULT '[]',   -- JSON array of video IDs the moderator watched
  reason     TEXT,
  ts         INTEGER NOT NULL,
  removed_ts INTEGER,
  PRIMARY KEY (type, id)
);
-- Append only: the service never updates or deletes a row here.
CREATE TABLE IF NOT EXISTS audit (
  n        INTEGER PRIMARY KEY AUTOINCREMENT,
  ts       INTEGER NOT NULL,
  actor    TEXT NOT NULL,
  action   TEXT NOT NULL,
  type     TEXT,
  id       TEXT,
  category TEXT,
  reason   TEXT
);
CREATE TABLE IF NOT EXISTS disputes (
  n          INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT NOT NULL,
  id         TEXT NOT NULL,
  contact    TEXT NOT NULL,              -- '' when the disputer gave none
  grounds    TEXT NOT NULL,
  state      TEXT NOT NULL DEFAULT 'open',  -- open | upheld | dismissed
  ts         INTEGER NOT NULL,
  decided_ts INTEGER
);
-- Titles looked up for the moderator page (YouTube Data API). Deleted after 30 days.
CREATE TABLE IF NOT EXISTS meta (
  type          TEXT NOT NULL,
  id            TEXT NOT NULL,
  title         TEXT,
  channel_id    TEXT,
  channel_title TEXT,
  ts            INTEGER NOT NULL,
  PRIMARY KEY (type, id)
);
-- Daily write counters, to keep one install or one household from flooding the service.
CREATE TABLE IF NOT EXISTS rate (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  n   INTEGER NOT NULL,
  PRIMARY KEY (day, key)
);
-- Moderator sign-in. A session is a random id in a cookie; only its SHA-256 is kept here. Expired rows are tidied daily.
CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
-- Failed sign-ins by salted network hash, to lock a network out after too many (10 in 15 minutes).
CREATE TABLE IF NOT EXISTS login_fails (
  ip_hash TEXT NOT NULL,
  ts      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS login_fails_ip ON login_fails (ip_hash, ts);
-- Moderator accounts. The owner is the ADMIN password / token (not a row here). status: pending (invited, no password
-- yet) | active | suspended. pw_hash has the same format as ADMIN_PASSWORD_HASH (password.mjs).
CREATE TABLE IF NOT EXISTS moderators (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  username     TEXT NOT NULL UNIQUE,      -- lower case, 3-20 of a-z 0-9 _ -
  display_name TEXT NOT NULL,
  pw_hash      TEXT NOT NULL DEFAULT '',
  role         TEXT NOT NULL DEFAULT 'moderator',
  status       TEXT NOT NULL DEFAULT 'pending',
  created      INTEGER NOT NULL,
  approved_by  TEXT,
  last_login   INTEGER
);
-- People who asked to become moderators. No email and no network address is kept; contact is optional free text.
-- Deleted 90 days after the owner decided.
CREATE TABLE IF NOT EXISTS applications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  username     TEXT NOT NULL,
  display_name TEXT NOT NULL,
  reason       TEXT NOT NULL,
  contact      TEXT,
  status       TEXT NOT NULL DEFAULT 'pending',   -- pending | approved | declined
  created      INTEGER NOT NULL,
  decided      INTEGER,
  decided_by   TEXT
);
-- One-time links (reset or invite): only the SHA-256 of the random token is kept.
CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash   TEXT PRIMARY KEY,
  moderator_id INTEGER NOT NULL,
  purpose      TEXT NOT NULL,                      -- reset | invite
  created      INTEGER NOT NULL,
  expires      INTEGER NOT NULL,
  created_by   TEXT NOT NULL,
  used         INTEGER NOT NULL DEFAULT 0
);
-- "I forgot my password": a request the owner sees. It holds the moderator id only, nothing the asker typed.
CREATE TABLE IF NOT EXISTS reset_requests (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  moderator_id INTEGER NOT NULL,
  ts           INTEGER NOT NULL,
  state        TEXT NOT NULL DEFAULT 'open'        -- open | issued | dismissed
);
-- A moderator's sign-in (the owner's stay in sessions). Only the SHA-256 of the cookie id is kept.
CREATE TABLE IF NOT EXISTS mod_sessions (
  id_hash      TEXT PRIMARY KEY,
  moderator_id INTEGER NOT NULL,
  created      INTEGER NOT NULL,
  expires      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS mod_sessions_mod ON mod_sessions (moderator_id);
CREATE INDEX IF NOT EXISTS audit_actor ON audit (actor, n);
