-- SPDX-License-Identifier: AGPL-3.0-only
-- Backups of a TV's block list: a separate D1 database (binding BACKUPS), so backups cannot fill the block list's.
-- Safe to run again: every statement is IF NOT EXISTS.
CREATE TABLE IF NOT EXISTS backups (
  id_hash TEXT PRIMARY KEY,   -- sha256 of the id the TV derives from the restore code
  data    TEXT NOT NULL,      -- encrypted on the TV; the service has no key
  updated INTEGER NOT NULL
);
-- Daily counters per network (salted hash), kept here so backup traffic never writes to the main database.
CREATE TABLE IF NOT EXISTS rate (
  day TEXT NOT NULL,
  key TEXT NOT NULL,
  n   INTEGER NOT NULL,
  PRIMARY KEY (day, key)
);
-- When a backup was last restored. A table of its own (not a column) so this file stays safe to run again. A row is
-- written at most once every 30 days per backup; a backup neither saved nor restored for 13 months (397 days) is deleted
-- by the daily run. A backup with no row here counts from its `updated` time.
CREATE TABLE IF NOT EXISTS backup_reads (
  id_hash TEXT PRIMARY KEY,
  ts      INTEGER NOT NULL
);
