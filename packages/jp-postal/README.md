# @jp-business-data/jp-postal

郵便番号（日本郵便 `utf_ken_all.csv`）：番号検索、都道府県 → 市区町村 → 町域 の階層、漢字・かなでの文字検索。

```ts
import { loadPostal } from "@jp-business-data/jp-postal/node"; // Node：data/postal.json.gz を読み込む
const postal = loadPostal();
postal.lookup("100-0001");        // [{ zip, prefecture, city, town, townKana, note }]
postal.prefectures();             // 47 都道府県
postal.cities("13");              // 東京都の市区町村
postal.towns("13101");            // 千代田区の町域
postal.search("さっぽろ おおどおり"); // 漢字・カタカナ・ひらがな（NFKC）
```

ファイルを読まない部分は `@jp-business-data/jp-postal`（`PostalIndex`、`parseUtfKenAll`、`normalizeSearchText`）にあります。
`node:fs` を使うのは `./node` だけです。

## データの生成

```
npm run build:postal                        # utf_ken_all.zip をダウンロードして data/postal.json.gz を書き出す
npm run build:postal -- --input utf_ken_all.zip --version 2026-11
```

バージョンは日本郵便の更新月（`YYYY-MM`）です。ダウンロードしたファイルの `Last-Modified`（UTC の月）、`--input` の場合はファイルの更新日時、または `--version` で指定します。元ファイルはリポジトリに入れません。

## 町域の整形

| 元データ | 結果 |
| --- | --- |
| 「以下に掲載がない場合」 | `town` は空（市区町村全体の郵便番号） |
| 「<市区町村>の次に番地がくる場合」 | `town` は空 |
| 「<市区町村>一円」（行政区域全体） | `town` は空 |
| 「大通西（１〜１９丁目）」 | `town` =「大通西」、`note` =「１〜１９丁目」。1 つの番号に複数行あり得ます |
| 「常盤（その他）」 | `town` =「常盤」、`note` =「その他」 |
| 「（」が閉じずに次の行へ続く町域（同じ郵便番号） | 分割前に行を連結（現在の `utf_ken_all.csv` にはこの形はありませんが、古いファイルにあったため残しています） |

それ以外は日本郵便の表記のまま（全角数字など）です。フラグ列（10〜15）は使いません。
市区町村名は郡を含みます（例：石狩郡当別町）。検索は両側を正規化します（NFKC、小文字、ひらがな → カタカナ）。
