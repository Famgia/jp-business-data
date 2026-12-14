/**
 * 離島 (islands): which rows are flagged `island`.
 *
 * Definition: an island other than the five main ones (北海道, 本州, 四国, 九州, 沖縄本島). Only islands that the
 * sources below name are flagged, so an island joined to the mainland by a bridge is flagged only if it is named.
 *
 * Sources (the lists were written by hand from these and checked against the codes and 町域 names of the file):
 *  - 離島振興対策実施地域一覧 (令和8年4月1日現在), 国土交通省 国土政策局, under 離島振興法
 *    https://www.mlit.go.jp/kokudoseisaku/chirit/content/001886615.pdf
 *  - 奄美群島振興開発特別措置法: 奄美市 and the 町村 of 大島郡 (奄美群島)
 *  - 小笠原諸島振興開発特別措置法: 小笠原村
 *  - 沖縄県の離島 (沖縄本島を除く): the municipalities that consist of islands only
 *
 * Two tiers:
 *  1. WHOLE_ISLAND_MUNICIPALITIES: every row of the municipality is flagged.
 *  2. PARTIAL_ISLAND_TOWNS: for a municipality that is only partly islands, the rows whose 町域 name starts with
 *     one of the listed names. A name is listed only when the source names the island and the name was found in
 *     the file. This tier is NOT complete: an island whose 町域 name could not be matched is missing.
 *
 * Not flagged on purpose: 沖縄本島 and its bridged neighbours, 淡路島, 天草上島・下島, 能登島 and other islands
 * that the sources above do not name.
 */

/** 地方公共団体コード of municipalities that lie wholly on islands, with the municipality name. */
export const WHOLE_ISLAND_MUNICIPALITIES: ReadonlyMap<string, string> = new Map([
  // 離島振興法
  ["01367", "奥尻町"], ["01517", "礼文町"], ["01518", "利尻町"], ["01519", "利尻富士町"],
  ["13361", "大島町"], ["13362", "利島村"], ["13363", "新島村"], ["13364", "神津島村"],
  ["13381", "三宅村"], ["13382", "御蔵島村"], ["13401", "八丈町"], ["13402", "青ヶ島村"],
  ["15224", "佐渡市"], ["15586", "粟島浦村"],
  ["32525", "海士町"], ["32526", "西ノ島町"], ["32527", "知夫村"], ["32528", "隠岐の島町"],
  ["34215", "江田島市"], ["34431", "大崎上島町"],
  ["37322", "土庄町"], ["37324", "小豆島町"], ["37364", "直島町"],
  ["38356", "上島町"],
  ["42209", "対馬市"], ["42210", "壱岐市"], ["42211", "五島市"], ["42383", "小値賀町"], ["42411", "新上五島町"],
  ["44322", "姫島村"],
  ["46213", "西之表市"], ["46303", "三島村"], ["46304", "十島村"],
  ["46501", "中種子町"], ["46502", "南種子町"], ["46505", "屋久島町"],
  // 小笠原諸島振興開発特別措置法
  ["13421", "小笠原村"],
  // 奄美群島振興開発特別措置法
  ["46222", "奄美市"], ["46523", "大和村"], ["46524", "宇検村"], ["46525", "瀬戸内町"], ["46527", "龍郷町"],
  ["46529", "喜界町"], ["46530", "徳之島町"], ["46531", "天城町"], ["46532", "伊仙町"], ["46533", "和泊町"],
  ["46534", "知名町"], ["46535", "与論町"],
  // 沖縄県の離島
  ["47207", "石垣市"], ["47214", "宮古島市"], ["47315", "伊江村"],
  ["47353", "渡嘉敷村"], ["47354", "座間味村"], ["47355", "粟国村"], ["47356", "渡名喜村"], ["47357", "南大東村"],
  ["47358", "北大東村"], ["47359", "伊平屋村"], ["47360", "伊是名村"], ["47361", "久米島町"],
  ["47375", "多良間村"], ["47381", "竹富町"], ["47382", "与那国町"],
]);

/** cityCode -> 町域 names (prefix match) that are islands, for municipalities that are only partly islands. */
export const PARTIAL_ISLAND_TOWNS: ReadonlyMap<string, readonly string[]> = new Map([
  ["01484", ["天売", "焼尻"]], // 羽幌町
  ["01662", ["大黒島"]], // 厚岸町
  ["04203", ["浦戸"]], // 塩竈市
  ["04581", ["江島"]], // 女川町
  ["06204", ["飛島"]], // 酒田市
  ["22205", ["初島"]], // 熱海市
  ["23445", ["篠島", "日間賀島"]], // 南知多町
  ["24211", ["坂手町", "神島町", "菅島町", "答志町"]], // 鳥羽市
  ["25204", ["沖島町"]], // 近江八幡市
  ["28201", ["家島町"]], // 姫路市
  ["28224", ["沼島"]], // 南あわじ市
  ["33103", ["犬島"]], // 岡山市東区
  ["33204", ["石島"]], // 玉野市
  ["33205", ["高島", "白石島", "北木島町", "真鍋島", "六島", "飛島"]], // 笠岡市
  ["34103", ["似島町"]], // 広島市南区
  ["34202", ["豊浜町斎島"]], // 呉市
  ["34205", ["百島町"]], // 尾道市
  ["34207", ["走島町"]], // 福山市
  ["34211", ["阿多田"]], // 大竹市
  ["35201", ["蓋井島", "六連島"]], // 下関市
  ["35204", ["見島", "相島", "大島"]], // 萩市
  ["35206", ["野島"]], // 防府市
  ["35208", ["柱島"]], // 岩国市
  ["35210", ["牛島"]], // 光市
  ["35212", ["平郡"]], // 柳井市
  ["35215", ["大津島"]], // 周南市
  ["35341", ["祝島", "八島"]], // 上関町
  ["35343", ["馬島"]], // 田布施町
  ["35344", ["佐合島"]], // 平生町
  ["36204", ["伊島町"]], // 阿南市
  ["37201", ["女木町", "男木町"]], // 高松市
  ["37202", ["牛島", "広島町", "手島町", "本島町"]], // 丸亀市
  ["37203", ["岩黒", "与島町", "櫃石"]], // 坂出市
  ["37205", ["伊吹町"]], // 観音寺市
  ["37404", ["高見", "佐柳"]], // 多度津町
  ["38201", ["安居島", "野忽那", "睦月", "津和地", "二神", "中島"]], // 松山市
  ["38202", ["馬島", "来島"]], // 今治市
  ["38203", ["戸島", "日振島"]], // 宇和島市
  ["38204", ["大島"]], // 八幡浜市
  ["38205", ["大島"]], // 新居浜市
  ["39208", ["沖の島町"]], // 宿毛市
  ["40106", ["馬島", "藍島"]], // 北九州市小倉北区
  ["40135", ["玄界島", "小呂島"]], // 福岡市西区
  ["40220", ["大島", "地島"]], // 宗像市
  ["40345", ["相島"]], // 新宮町
  ["41202", ["高島", "神集島"]], // 唐津市
  ["42201", ["池島町", "高島町"]], // 長崎市
  ["42202", ["宇久町", "高島町", "黒島町"]], // 佐世保市
  ["42207", ["大島村", "度島町"]], // 平戸市
  ["43215", ["御所浦町"]], // 天草市
  ["44207", ["保戸島"]], // 津久見市
  ["46201", ["新島町"]], // 鹿児島市
  ["46215", ["上甑町", "下甑町"]], // 薩摩川内市
  ["46404", ["獅子島"]], // 長島町
]);

/** True when the row belongs to an island under the rule above. `town` is the 町域 text as Japan Post writes it. */
export function isIsland(cityCode: string, town: string): boolean {
  if (WHOLE_ISLAND_MUNICIPALITIES.has(cityCode)) return true;
  return PARTIAL_ISLAND_TOWNS.get(cityCode)?.some((name) => town.startsWith(name)) ?? false;
}
