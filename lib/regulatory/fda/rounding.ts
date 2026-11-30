import { D, Dec, DecInput, dec } from "../../decimal";
import { NutrientId } from "../../nutrition/nutrients";
import { FdaSourceId, ReviewStatus } from "./sources";

/**
 * FDA Nutrition Facts rounding (21 CFR 101.9(c)). Each nutrient has its own rule.
 *
 * Tie-breaking: the regulation says "nearest". We use round-half-up on the unrounded
 * value; FDA's Food Labeling Guide rounding table is consistent with this, but the tie
 * convention is flagged for reviewer confirmation (ROUNDING_TIE_CONVENTION in docs).
 */
export interface DeclaredValue {
  /** Numeric declared value, or null when the declaration is textual (e.g. "less than 1 g"). */
  value: Dec | null;
  /** Text as it appears on the label, without the unit for numeric values. */
  display: string;
  ruleId: string;
  source: FdaSourceId;
  paragraph: string;
  reviewStatus: ReviewStatus;
}

export const roundToIncrement = (v: DecInput, inc: DecInput): Dec =>
  dec(v).div(inc).toDecimalPlaces(0, D.ROUND_HALF_UP).mul(inc);

const fmt = (d: Dec) => d.toString();

function declared(value: Dec | null, display: string, ruleId: string, paragraph: string, reviewStatus: ReviewStatus = "implemented_unreviewed"): DeclaredValue {
  return { value, display, ruleId, source: "21CFR101.9", paragraph, reviewStatus };
}

/** 101.9(c)(1): <5 kcal → 0; ≤50 → nearest 5; >50 → nearest 10. */
export function roundCalories(kcal: DecInput): DeclaredValue {
  const v = dec(kcal);
  if (v.lt(5)) return declared(dec(0), "0", "FDA.ROUND.CALORIES.LT5", "(c)(1)");
  if (v.lte(50)) { const r = roundToIncrement(v, 5); return declared(r, fmt(r), "FDA.ROUND.CALORIES.LE50", "(c)(1)"); }
  const r = roundToIncrement(v, 10);
  return declared(r, fmt(r), "FDA.ROUND.CALORIES.GT50", "(c)(1)");
}

/** 101.9(c)(2), (c)(2)(i), (c)(2)(ii): fats. <0.5 g → 0; <5 g → nearest 0.5 g; ≥5 g → nearest 1 g. */
export function roundFat(g: DecInput, ruleBase = "FDA.ROUND.FAT", paragraph = "(c)(2)"): DeclaredValue {
  const v = dec(g);
  if (v.lt("0.5")) return declared(dec(0), "0", `${ruleBase}.LT0_5`, paragraph);
  if (v.lt(5)) { const r = roundToIncrement(v, "0.5"); return declared(r, fmt(r), `${ruleBase}.LT5`, paragraph); }
  const r = roundToIncrement(v, 1);
  return declared(r, fmt(r), `${ruleBase}.GE5`, paragraph);
}

/** 101.9(c)(3): cholesterol. <2 mg → 0; 2–5 mg → "less than 5 mg"; >5 mg → nearest 5 mg. */
export function roundCholesterol(mg: DecInput): DeclaredValue {
  const v = dec(mg);
  if (v.lt(2)) return declared(dec(0), "0", "FDA.ROUND.CHOL.LT2", "(c)(3)");
  if (v.lte(5)) return declared(null, "less than 5", "FDA.ROUND.CHOL.2TO5", "(c)(3)");
  const r = roundToIncrement(v, 5);
  return declared(r, fmt(r), "FDA.ROUND.CHOL.GT5", "(c)(3)");
}

/** 101.9(c)(4): sodium. <5 mg → 0; 5–140 mg → nearest 5 mg; >140 mg → nearest 10 mg. */
export function roundSodium(mg: DecInput): DeclaredValue {
  const v = dec(mg);
  if (v.lt(5)) return declared(dec(0), "0", "FDA.ROUND.SODIUM.LT5", "(c)(4)");
  if (v.lte(140)) { const r = roundToIncrement(v, 5); return declared(r, fmt(r), "FDA.ROUND.SODIUM.5TO140", "(c)(4)"); }
  const r = roundToIncrement(v, 10);
  return declared(r, fmt(r), "FDA.ROUND.SODIUM.GT140", "(c)(4)");
}

/**
 * 101.9(c)(6) carbohydrate, fiber, sugars, added sugars and (c)(7) protein:
 * <0.5 g → 0; 0.5 to <1 g → "less than 1 g" (also permitted for <0.5 g, but we declare 0);
 * ≥1 g → nearest 1 g.
 */
export function roundGramsCarbProtein(g: DecInput, ruleBase: string, paragraph: string): DeclaredValue {
  const v = dec(g);
  if (v.lt("0.5")) return declared(dec(0), "0", `${ruleBase}.LT0_5`, paragraph);
  if (v.lt(1)) return declared(null, "less than 1", `${ruleBase}.LT1`, paragraph);
  const r = roundToIncrement(v, 1);
  return declared(r, fmt(r), `${ruleBase}.GE1`, paragraph);
}

/**
 * Absolute amounts of mandatory vitamins/minerals (101.9(c)(8)(iii) and the RDI table in
 * (c)(8)(iv), as amended 2016): vitamin D nearest 0.1 mcg, calcium nearest 10 mg,
 * iron nearest 0.1 mg, potassium nearest 10 mg.
 * Flagged needs_verification: confirm increments against the current eCFR text.
 */
const VM_INCREMENT: Partial<Record<NutrientId, string>> = {
  vitamin_d: "0.1",
  calcium: "10",
  iron: "0.1",
  potassium: "10",
};

export function roundVitaminMineralAmount(nid: NutrientId, amount: DecInput): DeclaredValue {
  const inc = VM_INCREMENT[nid];
  if (!inc) throw new Error(`No absolute-amount rounding rule implemented for ${nid}.`);
  const r = roundToIncrement(amount, inc);
  return declared(r, fmt(r), `FDA.ROUND.VM.${nid.toUpperCase()}`, "(c)(8)(iii)", "needs_verification");
}

export function roundDeclaredNutrient(nid: NutrientId, unrounded: DecInput): DeclaredValue {
  switch (nid) {
    case "energy": return roundCalories(unrounded);
    case "total_fat": return roundFat(unrounded, "FDA.ROUND.FAT", "(c)(2)");
    case "saturated_fat": return roundFat(unrounded, "FDA.ROUND.SATFAT", "(c)(2)(i)");
    case "trans_fat": return roundFat(unrounded, "FDA.ROUND.TRANSFAT", "(c)(2)(ii)");
    case "cholesterol": return roundCholesterol(unrounded);
    case "sodium": return roundSodium(unrounded);
    case "total_carbohydrate": return roundGramsCarbProtein(unrounded, "FDA.ROUND.CARB", "(c)(6)");
    case "dietary_fiber": return roundGramsCarbProtein(unrounded, "FDA.ROUND.FIBER", "(c)(6)(i)");
    case "total_sugars": return roundGramsCarbProtein(unrounded, "FDA.ROUND.SUGARS", "(c)(6)(ii)");
    case "added_sugars": return roundGramsCarbProtein(unrounded, "FDA.ROUND.ADDED_SUGARS", "(c)(6)(iii)");
    case "sugar_alcohols": return roundGramsCarbProtein(unrounded, "FDA.ROUND.SUGAR_ALCOHOL", "(c)(6)(iv)");
    case "allulose": return { ...roundGramsCarbProtein(unrounded, "FDA.ROUND.ALLULOSE", "(c)(6)"), reviewStatus: "needs_verification" };
    case "protein": return roundGramsCarbProtein(unrounded, "FDA.ROUND.PROTEIN", "(c)(7)");
    case "vitamin_d": case "calcium": case "iron": case "potassium":
      return roundVitaminMineralAmount(nid, unrounded);
  }
}

/** %DV for macronutrients etc.: nearest 1 percent (101.9(d)(7)(ii)). */
export function roundPercentDvMacro(pct: DecInput): Dec {
  return roundToIncrement(pct, 1);
}

/**
 * %DV for vitamins and minerals (101.9(c)(8)(iii)):
 * <2% → 0 (label may use an asterisked "not a significant source" statement instead);
 * ≤10% → nearest 2%; >10% to ≤50% → nearest 5%; >50% → nearest 10%.
 */
export function roundPercentDvVitaminMineral(pct: DecInput): Dec {
  const v = dec(pct);
  if (v.lt(2)) return dec(0);
  if (v.lte(10)) return roundToIncrement(v, 2);
  if (v.lte(50)) return roundToIncrement(v, 5);
  return roundToIncrement(v, 10);
}
