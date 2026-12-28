-- Compendium books: third-party books imported from Open5e, each kept apart by `source`.  The rows themselves are data,
-- imported into the hosted database; a fresh database starts with empty tables.  Safe to run again.
CREATE TABLE IF NOT EXISTS compendium_sources (
  key TEXT PRIMARY KEY, name TEXT NOT NULL, publisher TEXT NOT NULL DEFAULT '', license TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT ''
);
ALTER TABLE compendium_sources ADD COLUMN IF NOT EXISTS notice TEXT NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS compendium_entries (
  source TEXT NOT NULL REFERENCES compendium_sources(key) ON DELETE CASCADE,
  kind TEXT NOT NULL, ref TEXT NOT NULL, name TEXT NOT NULL, rank NUMERIC, data JSONB NOT NULL,
  PRIMARY KEY (source, kind, ref)
);
CREATE INDEX IF NOT EXISTS compendium_entries_browse ON compendium_entries (source, kind, lower(name));
CREATE TABLE IF NOT EXISTS compendium_licenses (key TEXT PRIMARY KEY, name TEXT NOT NULL, body TEXT NOT NULL);
ALTER TABLE compendium_sources ENABLE ROW LEVEL SECURITY;   -- like every table: no direct access through Supabase's data API
ALTER TABLE compendium_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE compendium_licenses ENABLE ROW LEVEL SECURITY;
