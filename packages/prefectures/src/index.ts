import { createListApi } from "@jp-business-data/standard-list";
import { list } from "./data.ts";

export type { Locale, StandardItem } from "@jp-business-data/standard-list";

/** The 47 prefectures; codes are JIS X 0401 ("01" Hokkaido ... "47" Okinawa). */
export const prefectures = createListApi(list);
