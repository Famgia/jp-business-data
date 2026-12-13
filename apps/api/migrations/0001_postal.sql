-- Postal data (Japan Post utf_ken_all, cleaned by @jp-business-data/jp-postal).
-- Filled by apps/api/scripts/export-postal-sql.ts, never by the API itself.

CREATE TABLE prefectures (
  code TEXT PRIMARY KEY,   -- JIS X 0401, "01".."47"
  name TEXT NOT NULL,
  kana TEXT NOT NULL
);

CREATE TABLE cities (
  code TEXT PRIMARY KEY,   -- 5 digits (JIS X 0402)
  pref_code TEXT NOT NULL REFERENCES prefectures (code),
  name TEXT NOT NULL,
  kana TEXT NOT NULL
);
CREATE INDEX cities_pref_code ON cities (pref_code);

CREATE TABLE towns (
  id INTEGER PRIMARY KEY,  -- keeps the order of the source file
  zip TEXT NOT NULL,       -- 7 digits
  city_code TEXT NOT NULL REFERENCES cities (code),
  name TEXT NOT NULL,      -- 町域 without the bracket part; '' = the whole city
  kana TEXT NOT NULL,
  note TEXT NOT NULL,      -- bracket part, '' if none
  search TEXT NOT NULL     -- normalised "<kanji address> <kana address>", see normalizeSearchText
);
CREATE INDEX towns_zip ON towns (zip);
CREATE INDEX towns_city_code ON towns (city_code);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
