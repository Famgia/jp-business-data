# @jp-business-data/jp-postal

郵便番号 (Japan Post `utf_ken_all.csv`): tra mã bưu điện, đi theo cây 都道府県 → 市区町村 → 町域, và tìm kiếm bằng kanji hoặc kana.

```ts
import { loadPostal } from "@jp-business-data/jp-postal/node"; // Node: đọc data/postal.json.gz
const postal = loadPostal();
postal.lookup("100-0001");        // [{ zip, prefecture, city, town, townKana, note }]
postal.prefectures();             // 47 都道府県
postal.cities("13");              // 市区町村 của Tokyo
postal.towns("13101");            // 町域 của 千代田区
postal.search("さっぽろ おおどおり"); // kanji / kana / hiragana, NFKC
```

Phần thuần (không đọc file) nằm ở `@jp-business-data/jp-postal`: `PostalIndex`, `parseUtfKenAll`, `normalizeSearchText`.
Chỉ `./node` dùng `node:fs`.

## Tạo dữ liệu

```
npm run build:postal                        # tải utf_ken_all.zip rồi ghi data/postal.json.gz
npm run build:postal -- --input utf_ken_all.zip --version 2026-11
```

Phiên bản = tháng cập nhật của Japan Post (`YYYY-MM`): lấy từ header `Last-Modified` của file tải về (tháng theo UTC),
hoặc thời gian sửa file nếu dùng `--input`, hoặc truyền `--version`. File gốc không bao giờ được ghi vào repo.

## Cách làm sạch dữ liệu (町域)

| Dữ liệu gốc | Kết quả |
| --- | --- |
| 「以下に掲載がない場合」 | `town` rỗng (mã bưu điện của cả 市区町村) |
| 「<市区町村>の次に番地がくる場合」 | `town` rỗng |
| 「<市区町村>一円」 (cả đơn vị hành chính) | `town` rỗng |
| 「大通西（１〜１９丁目）」 | `town` = 「大通西」, `note` = 「１〜１９丁目」; một mã có thể có nhiều dòng |
| 「常盤（その他）」 | `town` = 「常盤」, `note` = 「その他」 |
| 町域 có 「（」 mà chưa đóng 「）」, dòng sau cùng mã bưu điện | nối các dòng lại trước khi tách (file `utf_ken_all.csv` hiện tại không còn dòng kiểu này, file cũ có; giữ luật để an toàn) |

Phần còn lại giữ nguyên như Japan Post viết (số full-width...). Các cột cờ (10-15) không dùng.
Tên 市区町村 giữ cả 郡 (vd. 石狩郡当別町). Tìm kiếm chuẩn hoá cả hai phía: NFKC, chữ thường, hiragana → katakana.
