import { countries } from "@jp-business-data/countries";
import { currencies } from "@jp-business-data/currencies";
import { languages } from "@jp-business-data/languages";
import { prefectures } from "@jp-business-data/prefectures";
import type { Bindings } from "./env.ts";

export const DATASETS = ["countries", "currencies", "languages", "prefectures", "postal"] as const;
export type Dataset = (typeof DATASETS)[number];

export const isDataset = (name: string): name is Dataset => (DATASETS as readonly string[]).includes(name);

/** The data version of a dataset: it goes into the cache key and the ETag. */
export function dataVersion(dataset: Dataset, env: Pick<Bindings, "POSTAL_VERSION">): string {
  switch (dataset) {
    case "countries":
      return countries.version;
    case "currencies":
      return currencies.version;
    case "languages":
      return languages.version;
    case "prefectures":
      return prefectures.version;
    case "postal":
      return env.POSTAL_VERSION;
  }
}
