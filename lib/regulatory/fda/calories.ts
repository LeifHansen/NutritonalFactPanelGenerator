import { Dec, dec } from "../../decimal";
import { Finding } from "../../calculations/engine";
import { FdaSourceId, ReviewStatus } from "./sources";

/**
 * Energy calculation methods. 21 CFR 101.9(c)(1)(i) lists several permitted methods; Phase 1
 * implements two and records which one was used. Others (specific Atwater factors, bomb
 * calorimetry, method C with non-digestible carbohydrate factors) are documented as not
 * implemented in docs/REGULATORY_ENGINE.md.
 */
export type EnergyMethod = "GENERAL_FACTORS_4_4_9" | "SUM_OF_INGREDIENT_ENERGY";

export interface EnergyInputs {
  /** Unrounded per-serving grams. Null = unknown. */
  protein: Dec | null;
  totalCarbohydrate: Dec | null;
  totalFat: Dec | null;
  /** Grams of allulose included in total carbohydrate, if any (null = unknown, 0 = none). */
  allulose?: Dec | null;
  /** Grams of sugar alcohols, if any. */
  sugarAlcohols?: Dec | null;
  /** Per-serving energy summed from ingredient energy values. */
  ingredientEnergy?: Dec | null;
}

export interface EnergyResult {
  kcal: Dec | null;
  method: EnergyMethod;
  sources: FdaSourceId[];
  reviewStatus: ReviewStatus;
  findings: Finding[];
  breakdown: Record<string, string>;
}

/** FDA allulose guidance (nonbinding): allulose may be counted at 0.4 kcal/g. */
const ALLULOSE_KCAL_PER_G = "0.4";

export function calculateDeclaredCalories(method: EnergyMethod, x: EnergyInputs): EnergyResult {
  const findings: Finding[] = [];
  if (x.sugarAlcohols && x.sugarAlcohols.gt(0)) {
    findings.push({ code: "SUGAR_ALCOHOL_ENERGY_UNSUPPORTED", severity: "blocking", message: "Sugar alcohol energy factors are not implemented in Phase 1. Calories require qualified review." });
  }
  if (method === "SUM_OF_INGREDIENT_ENERGY") {
    return {
      kcal: x.ingredientEnergy ?? null,
      method,
      sources: ["21CFR101.9"],
      reviewStatus: "needs_verification",
      findings: [...findings, { code: "ENERGY_METHOD_REVIEW", severity: "warning", message: "Calories summed from ingredient energy values. Confirm the source data used a method permitted by 21 CFR 101.9(c)(1)(i)." }],
      breakdown: { ingredientEnergy: x.ingredientEnergy?.toString() ?? "unknown" },
    };
  }
  if (x.protein === null || x.totalCarbohydrate === null || x.totalFat === null) {
    return { kcal: null, method, sources: ["21CFR101.9"], reviewStatus: "implemented_unreviewed", findings: [...findings, { code: "ENERGY_INPUTS_MISSING", severity: "blocking", message: "Calories cannot be calculated until protein, total carbohydrate and total fat are known." }], breakdown: {} };
  }
  const allulose = x.allulose ?? dec(0);
  if (x.allulose === null) {
    findings.push({ code: "ALLULOSE_UNKNOWN", severity: "warning", message: "Allulose content is unknown; it was assumed to be included in carbohydrate at 4 kcal/g." });
  }
  const sources: FdaSourceId[] = ["21CFR101.9"];
  const protein = x.protein.mul(4);
  const fat = x.totalFat.mul(9);
  const digestibleCarb = x.totalCarbohydrate.minus(allulose);
  if (digestibleCarb.lt(0)) {
    findings.push({ code: "CARB_LESS_THAN_ALLULOSE", severity: "blocking", message: "Allulose exceeds total carbohydrate; check ingredient data." });
  }
  let carb = digestibleCarb.mul(4);
  if (allulose.gt(0)) {
    carb = carb.plus(allulose.mul(ALLULOSE_KCAL_PER_G));
    sources.push("FDA_ALLULOSE_GUIDANCE");
    findings.push({ code: "ALLULOSE_GUIDANCE_APPLIED", severity: "info", message: "Allulose counted at 0.4 kcal/g per nonbinding FDA guidance." });
  }
  return {
    kcal: protein.plus(carb).plus(fat),
    method,
    sources,
    reviewStatus: "implemented_unreviewed",
    findings,
    breakdown: { protein: protein.toString(), carbohydrate: carb.toString(), fat: fat.toString() },
  };
}
