# jp-business-data

日本の業務で使う**標準データ**（国・通貨・言語・都道府県・郵便番号）をまとめたオープンソースのライブラリと、Cloudflare Workers 上の **API**（`https://db.famgia.com`）です。
データセットごとに独立したパッケージとバージョンを持ち、ネットワークなしでローカルに使えます。

## データセット

| パッケージ | 内容 | 規格 | 出典 | データのライセンス |
| --- | --- | --- | --- | --- |
| `packages/countries` | 国・地域、名称（ja / vi / en） | ISO 3166-1 alpha-2 | Unicode CLDR 48.0 | Unicode License v3 |
| `packages/currencies` | 通貨、名称（ja / vi / en）、小数桁数（minor units） | ISO 4217 | Unicode CLDR 48.0、小数桁数は SIX Group の ISO 4217 一覧 | Unicode License v3 |
| `packages/languages` | 言語、名称（ja / vi / en） | BCP 47 | Unicode CLDR 48.0 | Unicode License v3 |
| `packages/prefectures` | 47 都道府県、名称（ja / vi / en） | JIS X 0401 | Unicode CLDR 48.0（subdivisions） | Unicode License v3 |
| `packages/jp-postal` | 郵便番号：番号検索、都道府県 → 市区町村 → 町域 の階層、文字検索。町域の種別・ビルの階・番地や丁目の範囲・離島を構造化。事業所の個別郵便番号を含む | 日本郵便 | 日本郵便 `utf_ken_all.csv` と `jigyosyo.zip`（事業所の個別郵便番号）、どちらも毎月更新 | 住所データ：日本郵便は著作権を主張しておらず、自由な配布を認めています（utf-readme.html：「郵便番号データに限っては日本郵便株式会社は著作権を主張しません。自由に配布していただいて結構です。」）。事業所データ：この文言は住所データの説明ページに載っており、事業所データのページには明示がありません。同じ郵便番号データとして同梱しています（明示の許諾が確認できたわけではありません） |
| `packages/standard-list` | 上の 4 パッケージ共通の型と検索関数 | | | MIT（コードのみ） |

ソースコードは **MIT**（`LICENSE`）。データは上表の出典のライセンスに従います。CLDR 由来のデータには Unicode License v3 の著作権表示と許諾表示が必要で、全文を `NOTICE` に収録しています。

**方針：** 新しいデータセットは、出典の利用条件を確認して記録してから追加します。

## パッケージの使い方

```ts
import { countries } from "@jp-business-data/countries";
countries.get("JP");            // { code: "JP", label: { ja: "日本", vi: "Nhật Bản", en: "Japan" } }
countries.name("JP", "ja");     // "日本"（locale は BCP 47。未対応の言語は英語）
countries.list();

import { currencies, minorUnits } from "@jp-business-data/currencies";
minorUnits("JPY");              // 0
```

パッケージは TypeScript ソースのまま（`exports` は `src/index.ts`）で、ビルド工程はまだありません。npm への公開はロードマップにあります。
`jp-postal` は `packages/jp-postal/README.md` を参照してください。

## データの生成

Node 22.18 以上が必要です（TypeScript を直接実行します）。

```
npm install
npm run build:postal                       # utf_ken_all.zip と jigyosyo.zip をダウンロード -> packages/jp-postal/data/postal.json.gz と jigyosyo.json.gz
npm run build:postal -- --input utf_ken_all.zip --version 2026-11
npm run build:cldr -- <CLDR の common/subdivisions ディレクトリ>   # CLDR から 4 つの一覧を再生成
```

`build:cldr` は国・通貨・言語の名称を実行中の Node の ICU（`process.versions.cldr`）から、都道府県の名称を同じ版の CLDR の `ja.xml`・`en.xml`・`vi.xml` から取得します。
ダウンロードした元ファイルはリポジトリに入れません（`.gitignore`）。整形済みのファイルだけをコミットします。
郵便番号データのバージョンは日本郵便の更新月（`YYYY-MM`）、CLDR 一覧のバージョンは `cldr-48.0` です。

## API

`https://db.famgia.com/api/<データセット>/v<n>/...`。データセットごとにパスのバージョンを持ちます（現在はすべて `v1`）。エラーは RFC 9457（`application/problem+json`）です。

| パス | 内容 |
| --- | --- |
| `/api/{countries,currencies,languages,prefectures}/v1` | データセットの説明（バージョン、規格、出典、ライセンス、件数） |
| `.../v1/items`、`.../v1/items/:code` | 一覧全体、1 件（コードの大文字小文字は区別しません）。通貨は `minorUnits` 付き |
| `/api/postal/v1` | 郵便番号データセットの説明 |
| `/api/postal/v1/codes/:code` | 番号で検索（`1000001` または `100-0001`）。住所と事業所の両方を `records` で返し、`source`（`address` / `office`）で区別 |
| `/api/postal/v1/prefectures` | 47 都道府県 |
| `/api/postal/v1/prefectures/:pref/cities` | 都道府県の市区町村（例 `13`） |
| `/api/postal/v1/cities/:city/towns` | 市区町村の町域（例 `13101`）。種別 `kind`、条件 `conditions`、離島 `island` など |
| `/api/postal/v1/cities/:city/buildings` | 市区町村のビル（階ごとに郵便番号があるもの）と、その階の一覧 |
| `/api/postal/v1/search?q=&limit=` | 漢字・カタカナ・ひらがなで検索。空白区切りで複数語、数字だけの語は郵便番号の前方一致。`q` は 2 文字以上・8 語まで、`limit` は 1〜100（既定 20） |
| `/api/<データセット>/v1/downloads`、`.../downloads/:file` | 全件ファイル（JSON、CSV、`json.gz`）の一覧とダウンロード（R2） |

### 保存場所

- 小さな固定一覧（countries、currencies、languages、prefectures）：**Worker のコードに同梱**。D1・R2 は読みません。
- 郵便番号（番号検索、文字検索、階層）：インデックス付きの **D1**（`migrations/0001_postal.sql`）。文字検索は正規化済みの列への `LIKE '%語%'` で全件走査になるため、結果をキャッシュし、長さを制限しています。利用が増えたら FTS5 に切り替えます（ロードマップ）。
- 毎月の全件ファイル：**R2**（非公開バケット、Worker 経由で配信）。

### キャッシュ

- 各データセットの GET 200 は Cache API（`caches.default`）で Cloudflare のエッジに保持します。**独自ドメインが必要**です（`*.workers.dev` では効きません）。
- **データのバージョンをキャッシュキーと `ETag`（`"<バージョン>-<内容のハッシュ>"`）に含めます。** 新しいバージョンが古いキャッシュに当たることはありません。`X-Data-Version` ヘッダー付き、`If-None-Match` には `304` を返します。
- `Cache-Control` は RFC 9111 に従います（ブラウザは `max-age`、エッジは `s-maxage`）。

| 種類 | max-age | s-maxage |
| --- | --- | --- |
| 固定一覧 | 1 日 | 7 日 |
| 郵便番号（番号、階層） | 1 時間 | 1 日 |
| 文字検索 | 1 分 | 1 時間 |
| ダウンロード一覧 | 5 分 | 5 分 |
| ダウンロードファイル | 1 日 | 1 日 |

- エラー（4xx、5xx、429）はキャッシュしません。
- 全件ダウンロードファイルも Cache API に保持します。キーにデータのバージョンを含むので、同じファイルの 2 回目以降は R2 を読みません（`X-Cache: HIT`、`If-None-Match` には `304`）。

### レート制限

- **D1 を読む郵便番号の経路だけ**を、クライアント IP（`CF-Connecting-IP`、無ければ `unknown`）ごとに **60 リクエスト／分**に制限します。対象は `/api/postal/v1/codes/...`、`/prefectures`、`/prefectures/:pref/cities`、`/cities/:city/towns`、`/search`。文字検索の長さ・語数・`limit` の制限は従来どおりです。
- 超えると `429`（RFC 9457 の `application/problem+json`）と `Retry-After: 60` を返します。この応答はキャッシュしません。
- **エッジキャッシュに当たったリクエストは数えません**（キャッシュを先に見て、D1 に届くものだけ数えます）。
- **制限しないもの**：固定一覧（countries、currencies、languages、prefectures）、`/api/postal/v1`（説明）、そして **ダウンロード（`/api/<データセット>/v1/downloads`、`.../downloads/:file`）は無料で開放しており、制限しません**。
- Workers の Rate Limiting バインディング（`wrangler.toml` の `[[ratelimits]]`、名前 `POSTAL_LIMIT`、`limit = 60`、`period = 60`）を使います。カウントは Cloudflare のロケーションごとで、おおよその値です。`namespace_id` はプレースホルダーです。wrangler 4.36 以上が必要です（このリポジトリは 4.173.1）。バインディングが無い環境（ローカル、テスト）では制限しません。

## Cloudflare へのデプロイ

`apps/api/wrangler.toml` の ID はプレースホルダー（`REPLACE_WITH_D1_DATABASE_ID`）です。手順：

```
cd apps/api
wrangler d1 create jp-business-data              # database_id を wrangler.toml に記入
wrangler r2 bucket create jp-business-data-downloads
wrangler d1 migrations apply jp-business-data --remote
npm run export:postal-sql                        # -> .generated/postal/*.sql（1 文 90 KB 未満、INSERT 1 回 100 行）
for f in .generated/postal/*.sql; do wrangler d1 execute jp-business-data --remote --file "$f"; done
npm run export:downloads                         # -> .generated/downloads/<データセット>/...
wrangler r2 object put jp-business-data-downloads/postal/postal-2026-11.csv --file .generated/downloads/postal/postal-2026-11.csv --remote   # ファイルごとに繰り返し
wrangler deploy --var POSTAL_VERSION:2026-11
```

D1 への取り込み：最初のファイルは `DELETE` で始まるので、最初からやり直しても安全です。取り込み中は郵便番号データが一時的に不完全になります（トランザクションは未使用）。

## 毎月の更新

`.github/workflows/monthly.yml`：ダウンロード、ビルド、テストを行い、新しいデータの PR を作ります。現在は**手動実行のみ**（`workflow_dispatch`）で、定期実行はまだ有効にしていません。

## ロードマップ

**第 1 段階：対応中**
- 国・通貨（小数桁数付き）・言語、多言語の名称（ISO 3166-1、ISO 4217、BCP 47、Unicode CLDR）
- 都道府県（JIS X 0401）
- 郵便番号：番号検索、文字検索、都道府県 → 市区町村 → 町域 の階層選択、町域の構造化（ビルの階・範囲・離島）、事業所の個別郵便番号（日本郵便、毎月）
- Cloudflare Workers 上の API（`db.famgia.com`、D1・R2・キャッシュ）と毎月の更新ジョブ

**第 2 段階：よく使う業務データ（候補、利用条件は未確認）**
- 祝日（内閣府、CSV）
- 市区町村コード（総務省、全国地方公共団体コード）
- 和暦（元号 ↔ 西暦）
- 市外局番（総務省、電話番号のハイフン位置）
- 期間ごとの消費税率（国税庁）

**第 3 段階：大きなデータ、または利用条件の確認が必要なもの**
- 法人番号（国税庁、全件ダウンロードと Web-API）
- 適格請求書発行事業者（インボイス、国税庁の公表サイト）
- 全銀コード：再配布できる公式の出典が見つかっていません。不可の場合は、利用者が自分で取得するためのツールのみ提供します。
- 日本標準産業分類（総務省）
- 住所の正規化：デジタル庁のアドレス・ベース・レジストリ（データ量が非常に大きい）

**共通**
- npm へのパッケージ公開（JS へのビルド工程が必要）
- API ドキュメントと利用状況のページ
- 呼び出し回数の制限
- 毎月の定期更新の有効化
- 全件走査が重い場合の FTS5 検索
