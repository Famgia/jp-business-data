import { createListApi } from "@jp-business-data/standard-list";
import { list } from "./data.ts";
import { MAX_MINOR_UNITS, minorUnits } from "./minor-units.ts";

export type { Locale, StandardItem } from "@jp-business-data/standard-list";
export { MAX_MINOR_UNITS, minorUnits };

/** ISO 4217 currencies. Use `minorUnits(code)` for the digits after the decimal point. */
export const currencies = createListApi(list);
