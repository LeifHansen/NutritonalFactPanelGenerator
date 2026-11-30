import { D, Dec, DecInput, dec } from "../../decimal";
import { Unit, isVolumeUnit, toMl } from "../../units";
import { ReviewStatus } from "./sources";

/**
 * RACC table subset for beverages, from 21 CFR 101.12(b) Table 2.
 * Each row must be verified against the current eCFR table before the ruleset is published.
 * Beverage categories in the app map to a RACC row; ambiguous categories (e.g. energy drinks,
 * plant-based beverages) are mapped with reviewStatus "needs_verification" and surface a
 * review warning in the UI.
 */
export interface RaccRow {
  id: string;
  productCategory: string;
  raccMl: number;
  label: string;
  reviewStatus: ReviewStatus;
}

export const BEVERAGE_RACC: RaccRow[] = [
  { id: "BEV_CARB_NONCARB", productCategory: "Beverages: carbonated and noncarbonated beverages, wine coolers, water", raccMl: 360, label: "12 fl oz", reviewStatus: "implemented_unreviewed" },
  { id: "BEV_COFFEE_TEA_FLAV", productCategory: "Beverages: coffee or tea, flavored and sweetened", raccMl: 360, label: "12 fl oz", reviewStatus: "implemented_unreviewed" },
  { id: "BEV_JUICE", productCategory: "Fruits and fruit juices: juices, nectars, fruit drinks; Vegetables: vegetable juice", raccMl: 240, label: "8 fl oz", reviewStatus: "needs_verification" },
  { id: "BEV_MILK", productCategory: "Dairy: milk, milk-based drinks (e.g. instant breakfast, meal replacement, cocoa)", raccMl: 240, label: "8 fl oz", reviewStatus: "needs_verification" },
];

export type BeverageCategory =
  | "sparkling" | "still" | "energy" | "sports" | "electrolyte" | "juice" | "tea" | "coffee"
  | "dairy" | "plant_based" | "functional" | "other";

/** Category → RACC row. `certain: false` means the mapping needs a qualified reviewer. */
export const CATEGORY_TO_RACC: Record<BeverageCategory, { raccId: string; certain: boolean; note?: string }> = {
  sparkling: { raccId: "BEV_CARB_NONCARB", certain: true },
  still: { raccId: "BEV_CARB_NONCARB", certain: true },
  sports: { raccId: "BEV_CARB_NONCARB", certain: true },
  electrolyte: { raccId: "BEV_CARB_NONCARB", certain: true },
  energy: { raccId: "BEV_CARB_NONCARB", certain: false, note: "Confirm the product is a conventional beverage, not a dietary supplement." },
  functional: { raccId: "BEV_CARB_NONCARB", certain: false, note: "Confirm conventional-food status and RACC category." },
  tea: { raccId: "BEV_COFFEE_TEA_FLAV", certain: false, note: "Unsweetened/unflavored tea may fall under a different row." },
  coffee: { raccId: "BEV_COFFEE_TEA_FLAV", certain: false, note: "Milk-based coffee drinks may fall under the milk-based drinks row." },
  juice: { raccId: "BEV_JUICE", certain: false, note: "Confirm juice vs. carbonated/noncarbonated beverage classification." },
  dairy: { raccId: "BEV_MILK", certain: false },
  plant_based: { raccId: "BEV_MILK", certain: false, note: "Plant-based milk alternatives: RACC classification requires review." },
  other: { raccId: "BEV_CARB_NONCARB", certain: false, note: "Category not specific enough to select a RACC." },
};

/**
 * For serving-size declarations, 1 fl oz = 30 mL (21 CFR 101.9(b)(5)(viii)).
 * This is NOT used for physical/batch calculations (which use exact US units).
 */
export const LABELING_ML_PER_FL_OZ = 30;

export type ServingDetermination =
  | { kind: "single_serving"; servingMl: Dec; servingsPerContainer: Dec; containerMl: Dec; raccMl: number; percentOfRacc: Dec; rule: string }
  | { kind: "dual_column_required"; servingMl: Dec; containerMl: Dec; raccMl: number; percentOfRacc: Dec; rule: string }
  | { kind: "multi_serving"; servingMl: Dec; servingsPerContainer: Dec; servingsDisplay: string; containerMl: Dec; raccMl: number; percentOfRacc: Dec; rule: string };

/**
 * 101.9(b)(6): an individually packaged product containing less than 200% of the RACC is a
 * single-serving container. Products containing at least 200% and up to and including 300%
 * of the RACC require dual-column labeling under 101.9(e)(6)(i) (exemptions in (e)(6)(ii)
 * are not modelled; flagged for review). Above 300%: serving = RACC.
 */
export function determineServingSize(container: { value: DecInput; unit: Unit }, raccMl: number): ServingDetermination {
  if (!isVolumeUnit(container.unit)) throw new Error("Beverage container size must be a volume.");
  const containerMl = toMl(container.value, container.unit);
  const pct = containerMl.div(raccMl).mul(100);
  if (pct.lt(200)) {
    return { kind: "single_serving", servingMl: containerMl, servingsPerContainer: dec(1), containerMl, raccMl, percentOfRacc: pct, rule: "21 CFR 101.9(b)(6)" };
  }
  if (pct.lte(300)) {
    return { kind: "dual_column_required", servingMl: dec(raccMl), containerMl, raccMl, percentOfRacc: pct, rule: "21 CFR 101.9(b)(6), (e)(6)(i)" };
  }
  const spc = containerMl.div(raccMl);
  return { kind: "multi_serving", servingMl: dec(raccMl), servingsPerContainer: spc, servingsDisplay: formatServingsPerContainer(spc), containerMl, raccMl, percentOfRacc: pct, rule: "21 CFR 101.9(b)(2), (b)(8)" };
}

/**
 * 101.9(b)(8)(i): servings per container rounded to the nearest whole number, except
 * between 2 and 5 servings, rounded to the nearest 0.5. "about" is used when the rounded
 * number is not exact.
 */
export function formatServingsPerContainer(spc: DecInput): string {
  const v = dec(spc);
  const r = v.gte(2) && v.lte(5) ? v.mul(2).toDecimalPlaces(0, D.ROUND_HALF_UP).div(2) : v.toDecimalPlaces(0, D.ROUND_HALF_UP);
  return r.eq(v) ? r.toString() : `about ${r.toString()}`;
}

/** Household measure for a beverage serving, e.g. "12 fl oz (360 mL)". */
export function householdMeasure(servingMl: DecInput, containerWord?: string): string {
  const ml = dec(servingMl);
  const mlText = ml.toDecimalPlaces(0, D.ROUND_HALF_UP).toString();
  if (containerWord) return `1 ${containerWord} (${mlText} mL)`;
  const floz = ml.div(LABELING_ML_PER_FL_OZ).toDecimalPlaces(1, D.ROUND_HALF_UP);
  const flozText = floz.isInteger() ? floz.toFixed(0) : floz.toString();
  return `${flozText} fl oz (${mlText} mL)`;
}
