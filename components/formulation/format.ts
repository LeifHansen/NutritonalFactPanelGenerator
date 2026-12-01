import { dec } from "@/lib/decimal";

/** Display-only rounding of a decimal string. Never used for label values. */
export const fmt = (v: string | null | undefined, dp = 2) => {
  if (v === null || v === undefined || v === "") return "—";
  try {
    return dec(v).toDecimalPlaces(dp).toString();
  } catch {
    return v;
  }
};
