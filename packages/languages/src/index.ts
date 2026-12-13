import { createListApi } from "@jp-business-data/standard-list";
import { list } from "./data.ts";

export type { Locale, StandardItem } from "@jp-business-data/standard-list";

/** BCP 47 languages (two-letter ISO 639-1 codes, plus zh-Hans and zh-Hant). */
export const languages = createListApi(list);
