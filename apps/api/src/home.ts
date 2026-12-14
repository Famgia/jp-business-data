import { Hono } from "hono";
import type { Bindings } from "./env.ts";

/** The introduction and guide page served at `/`. Static, Japanese, no external resources. */
export const HOME_HTML = `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>jp-business-data — 日本の業務データ API</title>
<meta name="description" content="郵便番号・事業所の個別郵便番号・都道府県・国・通貨・言語を、無料の API とダウンロードで提供します。">
<style>
  :root { color-scheme: light dark; --fg: #1a1d21; --muted: #5b6470; --line: #d9dde3; --bg: #ffffff; --soft: #f4f6f8; --accent: #007a64; }
  @media (prefers-color-scheme: dark) { :root { --fg: #e8eaed; --muted: #a3abb5; --line: #343a42; --bg: #14171a; --soft: #1d2126; --accent: #3cc7a6; } }
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.75 system-ui, -apple-system, "Hiragino Sans", "Noto Sans JP", sans-serif; color: var(--fg); background: var(--bg); }
  main { max-width: 960px; margin: 0 auto; padding: 48px 20px 80px; }
  h1 { font-size: 30px; margin: 0 0 8px; }
  h2 { font-size: 21px; margin: 48px 0 12px; padding-top: 8px; border-top: 1px solid var(--line); }
  h3 { font-size: 17px; margin: 28px 0 8px; }
  p, li { color: var(--fg); }
  .lead { color: var(--muted); margin: 0 0 24px; }
  a { color: var(--accent); }
  code, pre { font: 14px/1.6 ui-monospace, SFMono-Regular, Menlo, monospace; }
  code { background: var(--soft); padding: 1px 6px; border-radius: 4px; }
  pre { background: var(--soft); padding: 14px 16px; border-radius: 8px; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 15px; }
  th, td { text-align: left; vertical-align: top; padding: 8px 10px; border-bottom: 1px solid var(--line); }
  th { font-weight: 600; background: var(--soft); }
  th:last-child, td:last-child { white-space: nowrap; }
  .try { display: flex; gap: 8px; flex-wrap: wrap; margin: 12px 0; }
  .try input { flex: 1 1 220px; height: 44px; padding: 0 12px; font-size: 16px; border: 1px solid var(--line); border-radius: 8px; background: var(--bg); color: var(--fg); }
  .try button { height: 44px; padding: 0 20px; font-size: 16px; font-weight: 600; border: 0; border-radius: 8px; background: var(--accent); color: #fff; cursor: pointer; }
  .try input:focus-visible, .try button:focus-visible { outline: 3px solid var(--accent); outline-offset: 2px; }
  #result { min-height: 3em; white-space: pre-wrap; }
  .note { color: var(--muted); font-size: 15px; }
</style>
</head>
<body>
<main>
  <h1>jp-business-data</h1>
  <p class="lead">日本の業務でよく使う標準データ（郵便番号・事業所の個別郵便番号・都道府県・国・通貨・言語）を、無料の API とダウンロードで提供します。ソースコードとデータは <a href="https://github.com/Famgia/jp-business-data">GitHub</a> で公開しています。</p>

  <h2>試してみる</h2>
  <p>郵便番号（例 <code>100-0001</code>）、または地名・会社名（漢字・カタカナ・ひらがな）を入力してください。</p>
  <form class="try" id="try">
    <label for="q" class="note" style="flex-basis:100%">郵便番号または検索語</label>
    <input id="q" name="q" value="1000001" autocomplete="off">
    <button type="submit">検索する</button>
  </form>
  <pre id="result" aria-live="polite" hidden></pre>

  <h2>データセット</h2>
  <table>
    <tr><th>データ</th><th>内容</th><th>出典</th><th>更新</th></tr>
    <tr><td>郵便番号</td><td>住所の郵便番号 124,531 件。町域を整形し、種類（町域・市区町村全体・ビルの階・番地の範囲など）、ビル名と階、離島の印を付けています。</td><td>日本郵便</td><td>毎月</td></tr>
    <tr><td>事業所の個別郵便番号</td><td>大口事業所・私書箱の個別番号 22,408 件。会社名でも検索できます。</td><td>日本郵便</td><td>毎月</td></tr>
    <tr><td>都道府県</td><td>47 都道府県、名称（日本語・ベトナム語・英語）</td><td>JIS X 0401、Unicode CLDR</td><td>随時</td></tr>
    <tr><td>国・地域</td><td>ISO 3166-1 の国コードと多言語の名称</td><td>Unicode CLDR</td><td>随時</td></tr>
    <tr><td>通貨</td><td>ISO 4217 の通貨コード、名称、小数桁数</td><td>Unicode CLDR、ISO 4217</td><td>随時</td></tr>
    <tr><td>言語</td><td>BCP 47 の言語コードと名称</td><td>Unicode CLDR</td><td>随時</td></tr>
  </table>

  <h2>API</h2>
  <p>すべて <code>GET</code>、応答は JSON です。パスはデータセットごとにバージョンを持ちます（現在は <code>v1</code>）。エラーは RFC 9457 の <code>application/problem+json</code> で返します。</p>

  <h3>郵便番号</h3>
  <table>
    <tr><th>パス</th><th>内容</th></tr>
    <tr><td><code>/api/postal/v1/codes/{郵便番号}</code></td><td>番号から住所・事業所を引く（<code>1000001</code> と <code>100-0001</code> のどちらでも可）</td></tr>
    <tr><td><code>/api/postal/v1/search?q={語}&amp;limit={件数}</code></td><td>地名・ビル名・会社名で検索。空白で複数語、数字だけの語は郵便番号の前方一致。<code>q</code> は 2 文字以上、<code>limit</code> は 1〜100（既定 20）</td></tr>
    <tr><td><code>/api/postal/v1/prefectures</code></td><td>都道府県の一覧</td></tr>
    <tr><td><code>/api/postal/v1/prefectures/{都道府県コード}/cities</code></td><td>都道府県の市区町村（例 <code>13</code>）</td></tr>
    <tr><td><code>/api/postal/v1/cities/{市区町村コード}/towns</code></td><td>市区町村の町域（例 <code>13101</code>）</td></tr>
    <tr><td><code>/api/postal/v1/cities/{市区町村コード}/buildings</code></td><td>市区町村の高層ビルと階ごとの郵便番号</td></tr>
  </table>
  <pre>curl https://db.famgia.com/api/postal/v1/codes/100-0001
curl "https://db.famgia.com/api/postal/v1/search?q=おおてまち"</pre>

  <h3>国・通貨・言語・都道府県</h3>
  <table>
    <tr><th>パス</th><th>内容</th></tr>
    <tr><td><code>/api/{countries|currencies|languages|prefectures}/v1</code></td><td>データセットの説明（バージョン・出典・ライセンス・件数）</td></tr>
    <tr><td><code>/api/{…}/v1/items</code></td><td>一覧全体</td></tr>
    <tr><td><code>/api/{…}/v1/items/{コード}</code></td><td>1 件（例 <code>/api/currencies/v1/items/JPY</code>）</td></tr>
  </table>

  <h3>全件ダウンロード</h3>
  <p><code>/api/{データセット}/v1/downloads</code> でファイルの一覧（CSV・JSON・json.gz）を返します。ダウンロードは無料で、回数の制限はありません。</p>

  <h2>キャッシュと利用制限</h2>
  <ul>
    <li>応答には <code>ETag</code>（データのバージョン入り）と <code>Cache-Control</code> が付きます。<code>If-None-Match</code> を送ると、変わっていなければ <code>304</code> を返します。</li>
    <li>郵便番号の API（<code>/api/postal/</code>、ダウンロードを除く）は IP アドレスごとに 10 秒あたり 10 回までです。超えると 10 秒間 <code>429</code> を返します。キャッシュから返した応答も数えます。</li>
    <li>国・通貨・言語・都道府県の一覧とダウンロードには制限がありません。大量に使う場合は全件ファイルをダウンロードしてください。</li>
  </ul>

  <h2>パッケージ（オフライン利用）</h2>
  <p>同じデータを TypeScript のパッケージとしても提供します（npm への公開は準備中）。ネットワークなしで使えます。詳しくは <a href="https://github.com/Famgia/jp-business-data">GitHub の README</a> をご覧ください。</p>

  <h2>ライセンス</h2>
  <ul>
    <li>ソースコード：MIT</li>
    <li>国・通貨・言語・都道府県の名称：Unicode License v3（Unicode CLDR）。全文は <a href="https://github.com/Famgia/jp-business-data/blob/main/NOTICE">NOTICE</a> にあります。</li>
    <li>郵便番号：日本郵便は郵便番号データの著作権を主張せず、自由な配布を認めています（住所の郵便番号データの説明ページによる）。事業所の個別郵便番号のページには同様の記載はありません。</li>
  </ul>
  <p class="note">データは無保証です。重要な用途では出典の最新データと照合してください。</p>
</main>
<script>
  const form = document.getElementById("try");
  const out = document.getElementById("result");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const q = document.getElementById("q").value.trim();
    if (!q) return;
    const digits = q.replace(/[‐－ー-]/g, "").normalize("NFKC");
    const url = /^\\d{7}$/.test(digits)
      ? "/api/postal/v1/codes/" + digits
      : "/api/postal/v1/search?limit=10&q=" + encodeURIComponent(q);
    out.hidden = false;
    out.textContent = "検索中…";
    try {
      const response = await fetch(url);
      const body = await response.json();
      out.textContent = "GET " + url + "\\n\\n" + JSON.stringify(body, null, 2);
    } catch (error) {
      out.textContent = "読み込めませんでした。";
    }
  });
</script>
</body>
</html>`;

export function homeRoutes(): Hono<{ Bindings: Bindings }> {
  const app = new Hono<{ Bindings: Bindings }>();
  app.get("/", (c) =>
    c.html(HOME_HTML, 200, { "Cache-Control": "public, max-age=3600, s-maxage=86400" }),
  );
  return app;
}
