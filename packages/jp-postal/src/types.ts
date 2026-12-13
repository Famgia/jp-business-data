export interface PostalPrefecture {
  /** JIS X 0401 code, "01".."47". */
  code: string;
  name: string;
  kana: string;
}

export interface PostalCity {
  /** 地方公共団体コード (JIS X 0402), 5 digits; the first two are the prefecture code. */
  code: string;
  prefectureCode: string;
  /** As Japan Post writes it, including the 郡 for towns and villages, e.g. 石狩郡当別町. */
  name: string;
  kana: string;
}

/** One row of the cleaned file: a 郵便番号 and the 町域 it covers. */
export interface PostalTown {
  /** 7 digits, no hyphen. */
  zip: string;
  cityCode: string;
  /** 町域 without the bracket part; empty when the code covers the whole city. */
  name: string;
  kana: string;
  /** The bracket part of the 町域, e.g. "１〜１９丁目" for 大通西（１〜１９丁目）; empty if none. */
  note: string;
}

export interface PostalData {
  /** Japan Post update month, "YYYY-MM". */
  version: string;
  source: string;
  licence: string;
  prefectures: PostalPrefecture[];
  cities: PostalCity[];
  towns: PostalTown[];
}

/** A town with its city and prefecture: what lookups and searches return. */
export interface PostalRecord {
  zip: string;
  prefecture: PostalPrefecture;
  city: PostalCity;
  town: string;
  townKana: string;
  note: string;
}
