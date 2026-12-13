# jp-business-data

Thư viện mã nguồn mở chứa **dữ liệu chuẩn cho nghiệp vụ ở Nhật** (quốc gia, tiền tệ, ngôn ngữ, 都道府県, 郵便番号), kèm một **API trên Cloudflare Workers** tại `https://db.famgia.com`.
Repo đang ở chế độ riêng tư. Mỗi bộ dữ liệu là một gói riêng, có phiên bản riêng; dữ liệu dùng được cục bộ, không cần mạng.
KumiBase dùng các gói này, **không phụ thuộc vào API lúc chạy**.

## Các bộ dữ liệu

| Gói | Nội dung | Chuẩn | Nguồn | Giấy phép dữ liệu |
| --- | --- | --- | --- | --- |
| `packages/countries` | quốc gia, tên ja/vi/en | ISO 3166-1 alpha-2 | Unicode CLDR 48.0 | Unicode License v3 |
| `packages/currencies` | tiền tệ, tên ja/vi/en, số chữ số thập phân (minor units) | ISO 4217 | Unicode CLDR 48.0; minor units theo danh sách ISO 4217 của SIX Group | Unicode License v3 |
| `packages/languages` | ngôn ngữ, tên ja/vi/en | BCP 47 | Unicode CLDR 48.0 | Unicode License v3 |
| `packages/prefectures` | 47 都道府県, tên ja/vi/en | JIS X 0401 | Unicode CLDR 48.0 (subdivisions) | Unicode License v3 |
| `packages/jp-postal` | 郵便番号: tra mã, cây 都道府県 → 市区町村 → 町域, tìm kiếm | Japan Post | `utf_ken_all.csv` của 日本郵便, cập nhật hằng tháng | 日本郵便 không đòi bản quyền với dữ liệu mã bưu điện, cho phép phân phối tự do (utf-readme.html: 「郵便番号データに限っては日本郵便株式会社は著作権を主張しません。自由に配布していただいて結構です。」) |
| `packages/standard-list` | kiểu và hàm tra cứu dùng chung của bốn gói đầu | | | MIT (chỉ là code) |

Mã nguồn: **MIT** (file `LICENSE`). Dữ liệu giữ giấy phép của nguồn như bảng trên.
Dữ liệu CLDR theo Unicode License v3: phải giữ thông báo bản quyền và giấy phép khi phân phối (https://www.unicode.org/license.txt). Tài liệu này và `LICENSE` là chỗ ghi thông báo đó; trước khi công khai repo cần thêm nguyên văn thông báo Unicode vào file `NOTICE`.

**Quy tắc:** điều khoản/giấy phép của mỗi bộ dữ liệu phải được tra và ghi lại **trước khi** thêm bộ đó vào.

## Cách dùng gói

```ts
import { countries } from "@jp-business-data/countries";
countries.get("JP");            // { code: "JP", label: { ja: "日本", vi: "Nhật Bản", en: "Japan" } }
countries.name("JP", "vi");     // "Nhật Bản"   (locale là mã BCP 47; không biết thì dùng tiếng Anh)
countries.list();

import { currencies, minorUnits } from "@jp-business-data/currencies";
minorUnits("JPY");              // 0
```

Gói là TypeScript nguồn (`exports` trỏ vào `src/index.ts`), chưa có bước build; phát hành lên npm nằm trong lộ trình.
`jp-postal` xem `packages/jp-postal/README.md`.

## Làm ra dữ liệu

Cần Node 22.18 trở lên (chạy TypeScript trực tiếp).

```
npm install
npm run build:postal                       # tải utf_ken_all.zip -> packages/jp-postal/data/postal.json.gz
npm run build:postal -- --input utf_ken_all.zip --version 2026-11
npm run build:cldr -- <thư mục CLDR common/subdivisions>   # tạo lại 4 gói danh sách từ CLDR
```

`build:cldr` lấy tên quốc gia, tiền tệ, ngôn ngữ từ ICU của Node đang chạy (`process.versions.cldr`) và tên 都道府県 từ file `ja.xml`, `en.xml`, `vi.xml` của đúng bản CLDR đó.
File gốc tải về không được đưa vào repo (`.gitignore`); chỉ file đã làm sạch được commit.
Phiên bản dữ liệu postal = tháng cập nhật của Japan Post (`YYYY-MM`); phiên bản danh sách CLDR = `cldr-48.0`.

## API

Địa chỉ `https://db.famgia.com/api/<bộ>/v<n>/...`; mỗi bộ có số phiên bản đường dẫn riêng (hiện đều `v1`). Lỗi theo RFC 9457 (`application/problem+json`).

| Đường dẫn | Nội dung |
| --- | --- |
| `/api/{countries,currencies,languages,prefectures}/v1` | mô tả bộ (phiên bản, chuẩn, nguồn, giấy phép, số mục) |
| `.../v1/items` , `.../v1/items/:code` | toàn bộ danh sách; một mục (mã không phân biệt hoa thường). Tiền tệ có thêm `minorUnits` |
| `/api/postal/v1` | mô tả bộ postal |
| `/api/postal/v1/codes/:code` | tra mã (`1000001` hoặc `100-0001`) |
| `/api/postal/v1/prefectures` | 47 都道府県 |
| `/api/postal/v1/prefectures/:pref/cities` | 市区町村 của một 都道府県 (`13`) |
| `/api/postal/v1/cities/:city/towns` | 町域 của một 市区町村 (`13101`) |
| `/api/postal/v1/search?q=&limit=` | tìm bằng kanji/kana/hiragana, nhiều từ cách nhau bằng dấu cách; từ toàn số là đầu mã bưu điện; `q` ≥ 2 ký tự, tối đa 8 từ, `limit` 1-100 (mặc định 20) |
| `/api/<bộ>/v1/downloads` , `.../downloads/:file` | danh sách và tải file đầy đủ (JSON, CSV, `json.gz`) từ R2 |

### Nơi lưu dữ liệu

- Danh sách nhỏ cố định (countries, currencies, languages, prefectures): **gói thẳng vào code của Worker**, không đọc D1/R2.
- Postal (tra mã, tìm kiếm, cây địa chỉ): **D1** có chỉ mục (`migrations/0001_postal.sql`). Tìm kiếm dùng `LIKE '%từ%'` trên cột đã chuẩn hoá, tức là quét bảng (khoảng 12 vạn dòng mỗi lần chưa có trong cache); vì vậy kết quả tìm kiếm được cache và có giới hạn độ dài. Nếu số lần gọi lớn thì đổi sang FTS5 (trong lộ trình).
- File tải đầy đủ hằng tháng: **R2** (bucket riêng tư, phát qua Worker).

### Cache

- Mọi GET 200 của các bộ được giữ ở edge của Cloudflare bằng Cache API (`caches.default`); **cần tên miền riêng** (không hoạt động trên `*.workers.dev`).
- **Phiên bản dữ liệu nằm trong khoá cache và trong `ETag`** (`"<phiên bản>-<băm nội dung>"`); phiên bản mới không bao giờ gặp mục cache cũ. Có `X-Data-Version`. `If-None-Match` trả `304`.
- `Cache-Control` theo RFC 9111 (`max-age` cho trình duyệt, `s-maxage` cho edge):

| Loại | max-age | s-maxage |
| --- | --- | --- |
| danh sách cố định | 1 ngày | 7 ngày |
| postal (mã, cây địa chỉ) | 1 giờ | 1 ngày |
| tìm kiếm | 1 phút | 1 giờ |
| danh sách file tải | 5 phút | 5 phút |
| file tải (stream, không qua cache middleware) | 1 ngày | |

- Lỗi (4xx, 5xx) không được cache.

## Đưa lên Cloudflare (chưa làm; chỉ khi chủ dự án bảo)

`apps/api/wrangler.toml` chỉ chứa chỗ giữ chỗ (`REPLACE_WITH_D1_DATABASE_ID`). Thứ tự khi đến lúc:

```
cd apps/api
wrangler d1 create jp-business-data              # điền database_id vào wrangler.toml
wrangler r2 bucket create jp-business-data-downloads
wrangler d1 migrations apply jp-business-data --remote
npm run export:postal-sql                        # -> .generated/postal/*.sql (câu lệnh < 90 KB, 100 dòng mỗi INSERT)
for f in .generated/postal/*.sql; do wrangler d1 execute jp-business-data --remote --file "$f"; done
npm run export:downloads                         # -> .generated/downloads/<bộ>/...
wrangler r2 object put jp-business-data-downloads/postal/postal-2026-11.csv --file .generated/downloads/postal/postal-2026-11.csv --remote   # lặp cho từng file
wrangler deploy --var POSTAL_VERSION:2026-11
```

Nhập D1: file đầu bắt đầu bằng `DELETE`, nên chạy lại từ file đầu là an toàn; trong lúc nhập, dữ liệu postal tạm thời không đầy đủ (chưa dùng giao dịch).

## Cập nhật hằng tháng

`.github/workflows/monthly.yml`: tải, build, test, mở PR chứa file dữ liệu mới. Hiện **chỉ chạy tay** (`workflow_dispatch`); lịch tự động bật khi chủ dự án bảo.

## Lộ trình

**Phần 1 — đang làm (chủ dự án chốt 2026-12-14)**
- Quốc gia, tiền tệ (kèm số chữ số thập phân), ngôn ngữ, tên đa ngôn ngữ (ISO 3166-1, ISO 4217, BCP 47, Unicode CLDR).
- 都道府県 (JIS X 0401).
- 郵便番号: tra mã, tìm chữ, chọn theo tầng 都道府県 → 市区町村 → 町域 (Japan Post, hằng tháng).
- API trên Cloudflare Workers ở `db.famgia.com` (D1, R2, cache) và job cập nhật hằng tháng.

**Phần 2 — dữ liệu nghiệp vụ hay dùng (gợi ý, chưa tra điều khoản)**
- 祝日 (内閣府, CSV).
- 市区町村コード (総務省, 全国地方公共団体コード).
- 事業所の個別郵便番号 (Japan Post).
- 和暦 (元号 ↔ dương lịch).
- 市外局番 (総務省, để đặt dấu gạch số điện thoại).
- 消費税率 theo thời kỳ (国税庁).

**Phần 3 — dữ liệu lớn hoặc điều khoản cần tra kỹ**
- 法人番号 (国税庁, tải nguyên bộ và Web-API).
- 適格請求書発行事業者 / インボイス (国税庁, trang công bố).
- 全銀コード: chưa có nguồn chính thức cho phép phát lại; nếu không được thì chỉ làm công cụ để người dùng tự tải.
- 日本標準産業分類 (総務省).
- Chuẩn hoá địa chỉ: アドレス・ベース・レジストリ của デジタル庁 (dữ liệu rất lớn).

**Việc chung**
- Công khai repo khi chủ dự án duyệt (kèm file `NOTICE` của Unicode).
- Phát hành các gói lên npm (cần bước build ra JS).
- Trang tài liệu API và số liệu sử dụng.
- Giới hạn số lần gọi.
- Bật lịch tự cập nhật hằng tháng.
- Tìm kiếm bằng FTS5 nếu quét bảng tốn kém.
