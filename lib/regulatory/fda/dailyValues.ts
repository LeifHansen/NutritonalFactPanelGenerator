import { Dec, DecInput, dec } from "../../decimal";
import { NutrientId } from "../../nutrition/nutrients";
import { roundPercentDvMacro, roundPercentDvVitaminMineral } from "./rounding";
import { ReviewStatus } from "./sources";

/**
 * Daily Values for adults and children 4 years and older.
 * DRVs: 21 CFR 101.9(c)(9). RDIs: 21 CFR 101.9(c)(8)(iv). Values as amended by the
 * 2016 Nutrition Facts final rule (81 FR 33742).
 *
 * Total sugars and trans fat have no DV. Protein %DV is voluntary for this population and,
 * when declared, requires a PDCAAS-corrected amount (101.9(c)(7)(ii)); not implemented in
 * Phase 1, so protein %DV is never computed automatically.
 */
export interface DailyValueSet {
  id: string;
  population: "adults_and_children_4_plus";
  values: Partial<Record<NutrientId, { amount: string; kind: "macro" | "vitamin_mineral" }>>;
  reviewStatus: ReviewStatus;
}

export const DV_ADULTS_2016: DailyValueSet = {
  id: "FDA_DV_ADULT_2016",
  population: "adults_and_children_4_plus",
  reviewStatus: "implemented_unreviewed",
  values: {
    total_fat: { amount: "78", kind: "macro" },
    saturated_fat: { amount: "20", kind: "macro" },
    cholesterol: { amount: "300", kind: "macro" },
    sodium: { amount: "2300", kind: "macro" },
    total_carbohydrate: { amount: "275", kind: "macro" },
    dietary_fiber: { amount: "28", kind: "macro" },
    added_sugars: { amount: "50", kind: "macro" },
    vitamin_d: { amount: "20", kind: "vitamin_mineral" },
    calcium: { amount: "1300", kind: "vitamin_mineral" },
    iron: { amount: "18", kind: "vitamin_mineral" },
    potassium: { amount: "4700", kind: "vitamin_mineral" },
  },
};

export interface PercentDv {
  unrounded: Dec;
  declared: Dec;
  basis: "unrounded_amount";
}

/**
 * %DV = amount ÷ DV × 100. 101.9(d)(7)(ii) permits using either the declared (rounded) or
 * the actual (unrounded) amount; this engine uses the unrounded amount and records that choice.
 */
export function calculateDailyValue(nid: NutrientId, unroundedAmount: DecInput, set: DailyValueSet = DV_ADULTS_2016): PercentDv | null {
  const dv = set.values[nid];
  if (!dv) return null;
  const pct = dec(unroundedAmount).div(dv.amount).mul(100);
  return {
    unrounded: pct,
    declared: dv.kind === "macro" ? roundPercentDvMacro(pct) : roundPercentDvVitaminMineral(pct),
    basis: "unrounded_amount",
  };
}
