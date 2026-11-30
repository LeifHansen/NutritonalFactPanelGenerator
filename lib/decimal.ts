import Decimal from "decimal.js";

/**
 * Shared Decimal constructor for every regulatory-sensitive calculation.
 * 40 significant digits so intermediate results never lose precision before
 * the regulatory rounding stage. Never use JS number arithmetic for nutrient math.
 */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;
export type DecInput = Dec | string | number;
export const dec = (v: DecInput): Dec => new D(v);
