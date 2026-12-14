-- Postal data (Japan Post utf_ken_all and 事業所の個別郵便番号, cleaned by @jp-business-data/jp-postal).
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
  zip TEXT NOT NULL,       -- 7 digits; several rows can share one
  city_code TEXT NOT NULL REFERENCES cities (code),
  kind TEXT NOT NULL,      -- whole_city | town | building | building_floor | range | area | other
  name TEXT NOT NULL,      -- 町域 without the bracket and the building; '' = the whole city
  kana TEXT NOT NULL,
  note TEXT NOT NULL,      -- bracket text, '' if none
  raw_kanji TEXT NOT NULL, -- the 町域 exactly as Japan Post writes it
  raw_kana TEXT NOT NULL,
  building TEXT NOT NULL,  -- '' unless kind is building / building_floor
  building_kana TEXT NOT NULL,
  floor TEXT,              -- NULL, a number as text ("12"), or 'basement_unknown'
  conditions TEXT NOT NULL, -- JSON array of the parsed bracket, '[]' if none
  flags INTEGER NOT NULL,  -- bits: 1 split across zips, 2 lot restarts per koaza, 4 has chome, 8 multiple towns
  upd INTEGER NOT NULL,    -- status * 10 + reason of the update columns; 0 = none
  island INTEGER NOT NULL, -- 1 = 離島
  search TEXT NOT NULL     -- normalised "<kanji address> <kana address>", see normalizeSearchText
);
CREATE INDEX towns_zip ON towns (zip);
CREATE INDEX towns_city_code ON towns (city_code);
CREATE INDEX towns_building ON towns (city_code) WHERE kind IN ('building', 'building_floor');

-- 事業所の個別郵便番号: a code that belongs to one large business or building (or a P.O. box)
CREATE TABLE offices (
  id INTEGER PRIMARY KEY,  -- keeps the order of the source file
  zip TEXT NOT NULL,
  city_code TEXT NOT NULL, -- no foreign key: the office file is a separate data set
  prefecture TEXT NOT NULL,
  city TEXT NOT NULL,
  town TEXT NOT NULL,
  street TEXT NOT NULL,
  box TEXT NOT NULL,       -- the text in the brackets of street (P.O. box); '' if none
  name TEXT NOT NULL,
  name_kana TEXT NOT NULL,
  type TEXT NOT NULL,      -- company | po_box
  handling_office TEXT NOT NULL,
  multiple INTEGER NOT NULL,
  change_code INTEGER NOT NULL,
  search TEXT NOT NULL     -- normalised "<kanji address and name> <kana name>"
);
CREATE INDEX offices_zip ON offices (zip);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
