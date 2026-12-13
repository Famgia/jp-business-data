/**
 * Digits after the decimal point of each currency ("minor unit" / exponent of ISO 4217). The
 * currency list (CLDR) does not carry them. Source: ISO 4217 list one, kept by SIX Group, the
 * maintenance agency (https://www.six-group.com/en/products-services/financial-information/data-standards.html);
 * CLDR `currencyData` fractions agree. Only the currencies that are NOT 2 are listed; every other
 * code of the currency list has 2.
 */
const ZERO = ["BIF", "CLP", "DJF", "GNF", "ISK", "JPY", "KMF", "KRW", "PYG", "RWF", "UGX", "UYI", "VND", "VUV", "XAF", "XOF", "XPF"];
const THREE = ["BHD", "IQD", "JOD", "KWD", "LYD", "OMR", "TND"];
const FOUR = ["CLF", "UYW"];

const EXPONENT = new Map<string, number>([...ZERO.map((c): [string, number] => [c, 0]), ...THREE.map((c): [string, number] => [c, 3]), ...FOUR.map((c): [string, number] => [c, 4])]);

/** Most digits after the point any currency has: the width of the amount column. */
export const MAX_MINOR_UNITS = 4;
/** Digits after the point of a currency code (ISO 4217): 0 for JPY, 2 for USD, 3 for BHD. */
export const minorUnits = (code: string): number => EXPONENT.get(code) ?? 2;
