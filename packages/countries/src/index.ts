import { createListApi } from "@jp-business-data/standard-list";
import { list } from "./data.ts";

export type { Locale, StandardItem } from "@jp-business-data/standard-list";

/** ISO 3166-1 alpha-2 countries. `countries.get("JP")`, `countries.name("JP", "vi")`, `countries.list()`. */
export const countries = createListApi(list);
