-- The government lists, read once a day.
CREATE TABLE IF NOT EXISTS agencies (id INTEGER PRIMARY KEY, country TEXT NOT NULL, name TEXT NOT NULL, norm TEXT NOT NULL, licence TEXT, lic_norm TEXT, status_raw TEXT, state TEXT, valid_to TEXT, phone TEXT, former TEXT);
CREATE INDEX IF NOT EXISTS agencies_norm ON agencies (country, norm);
CREATE INDEX IF NOT EXISTS agencies_lic ON agencies (country, lic_norm);
CREATE TABLE IF NOT EXISTS lists (country TEXT PRIMARY KEY, authority TEXT, source_url TEXT, read_at TEXT, rows INTEGER, site_count INTEGER);
-- Test runs. No offers from real visitors are ever stored here.
CREATE TABLE IF NOT EXISTS runs (id INTEGER PRIMARY KEY, suite TEXT, case_id TEXT, version TEXT, at TEXT, expected TEXT, got TEXT, pass INTEGER, ms INTEGER, detail TEXT);
-- Background jobs and hourly visitor counts.
CREATE TABLE IF NOT EXISTS queue (id INTEGER PRIMARY KEY, kind TEXT, args TEXT, state TEXT, at INTEGER DEFAULT 0, tries INTEGER DEFAULT 0, note TEXT);
CREATE TABLE IF NOT EXISTS meter (k TEXT PRIMARY KEY, n INTEGER);
-- The last answer the Philippine directory gave about an agency, for when the site is down.
CREATE TABLE IF NOT EXISTS records (country TEXT, name TEXT, licence TEXT, body TEXT, read_at TEXT, PRIMARY KEY (country, name, licence));
