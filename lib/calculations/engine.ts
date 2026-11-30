import { Dec, DecInput, dec } from "../decimal";
import { Unit, UnitError, isMassUnit, toGrams, toMl } from "../units";
import { NUTRIENTS, NutrientId, NutrientUnit, ValueStatus } from "../nutrition/nutrients";

export const CALCULATION_ENGINE_VERSION = "0.1.0";

/** A nutrient value as stored on an ingredient (version). */
export interface NutrientValueInput {
  /** Amount in the nutrient's canonical unit (see NUTRIENTS[id].unit). Null when unknown. */
  amount: DecInput | null;
  /** Reference basis the amount is expressed against, e.g. 100 g or 100 mL. */
  per: { value: DecInput; unit: Unit };
  status: ValueStatus;
  source?: string;
}

export interface FormulationIngredientInput {
  /** Line id in the formulation. */
  lineId: string;
  ingredientVersionId: string;
  name: string;
  quantity: { value: DecInput; unit: Unit };
  /** g/mL. Required when quantity or nutrient basis is volumetric. */
  densityGPerMl?: DecInput;
  nutrients: Partial<Record<NutrientId, NutrientValueInput>>;
}

export type Yield =
  | { kind: "volume"; value: DecInput; unit: Unit; finishedDensityGPerMl?: DecInput }
  | { kind: "mass"; value: DecInput; unit: Unit; finishedDensityGPerMl?: DecInput };

/**
 * Explicit nutrient-specific adjustment, e.g. vitamin retention after heat treatment.
 * Applied to the batch total of that nutrient. Water loss is expressed through the
 * finished yield, never through a blanket factor on all nutrients.
 */
export interface RetentionAdjustment {
  nutrientId: NutrientId;
  /** Fraction retained, 0..1 (values above 1 are rejected). */
  retainedFraction: DecInput;
  justification: string;
}

export interface FormulationInput {
  ingredients: FormulationIngredientInput[];
  finishedYield: Yield;
  adjustments?: RetentionAdjustment[];
}

export type Severity = "info" | "warning" | "blocking";

export interface Finding {
  code: string;
  severity: Severity;
  message: string;
  lineId?: string;
  nutrientId?: NutrientId;
}

const SEVERITY_RANK: Record<Severity, number> = { blocking: 0, warning: 1, info: 2 };
/** Sort comparator: blocking first, then warnings, then information. */
export const bySeverity = (a: Finding, b: Finding) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];

export interface Contribution {
  lineId: string;
  name: string;
  /** Amount contributed to the whole batch in the nutrient's canonical unit. */
  amount: Dec | null;
  status: ValueStatus | "missing";
}

export interface NutrientTotal {
  nutrientId: NutrientId;
  unit: NutrientUnit;
  /** Total in batch. Null if any contributing ingredient is unknown (never zero-filled). */
  batchTotal: Dec | null;
  /** Sum over ingredients with known values (useful for "at least" reporting). */
  knownPartialTotal: Dec;
  complete: boolean;
  missingLineIds: string[];
  contributions: Contribution[];
  retainedFraction: Dec;
}

export interface CalculationResult {
  engineVersion: string;
  ingredientMassesG: Record<string, Dec>;
  totalIngredientMassG: Dec;
  finishedMassG: Dec | null;
  finishedVolumeMl: Dec | null;
  nutrients: Record<NutrientId, NutrientTotal>;
  findings: Finding[];
}

function ingredientMassG(line: FormulationIngredientInput): Dec {
  return toGrams(line.quantity.value, line.quantity.unit, line.densityGPerMl);
}

/** Nutrient amount per gram of ingredient, or throws when the basis cannot be converted. */
function amountPerGram(line: FormulationIngredientInput, v: NutrientValueInput): Dec {
  const basisG = toGrams(v.per.value, v.per.unit, line.densityGPerMl);
  if (basisG.lte(0)) throw new UnitError("Nutrient reference basis must be greater than zero.");
  return dec(v.amount as DecInput).div(basisG);
}

const ZERO_CONTRIBUTING: ValueStatus[] = ["explicit_zero", "below_detection_limit", "trace", "not_applicable"];

/**
 * Deterministic batch calculation:
 *   contribution = ingredient mass × nutrient concentration
 *   concentration = batch total ÷ verified finished yield
 * Unknown values make the nutrient incomplete; they are never replaced with zero.
 */
export function calculateFormulation(input: FormulationInput, nutrientIds: NutrientId[]): CalculationResult {
  const findings: Finding[] = [];
  const masses: Record<string, Dec> = {};
  let totalMass = dec(0);

  for (const line of input.ingredients) {
    try {
      const q = dec(line.quantity.value);
      if (q.lt(0)) throw new UnitError("Quantity cannot be negative.");
      const m = ingredientMassG(line);
      masses[line.lineId] = m;
      totalMass = totalMass.plus(m);
    } catch (e) {
      findings.push({
        code: "INGREDIENT_MASS_UNRESOLVED",
        severity: "blocking",
        lineId: line.lineId,
        message: `${line.name}: ${(e as Error).message} Add a density or enter the quantity by weight.`,
      });
    }
  }

  // Finished yield
  let finishedMassG: Dec | null = null;
  let finishedVolumeMl: Dec | null = null;
  const y = input.finishedYield;
  try {
    if (dec(y.value).lte(0)) throw new UnitError("Finished batch yield must be greater than zero.");
    if (y.kind === "volume") {
      if (isMassUnit(y.unit)) throw new UnitError("Volume yield was given in a mass unit.");
      finishedVolumeMl = toMl(y.value, y.unit);
      if (y.finishedDensityGPerMl !== undefined) finishedMassG = finishedVolumeMl.mul(y.finishedDensityGPerMl);
    } else {
      if (!isMassUnit(y.unit)) throw new UnitError("Mass yield was given in a volume unit.");
      finishedMassG = toGrams(y.value, y.unit);
      if (y.finishedDensityGPerMl !== undefined) finishedVolumeMl = finishedMassG.div(y.finishedDensityGPerMl);
    }
  } catch (e) {
    findings.push({ code: "FINISHED_YIELD_INVALID", severity: "blocking", message: (e as Error).message });
  }

  if (finishedMassG && finishedMassG.gt(totalMass) && Object.keys(masses).length === input.ingredients.length) {
    findings.push({
      code: "YIELD_EXCEEDS_INPUTS",
      severity: "warning",
      message: `Finished batch mass (${finishedMassG.toFixed(1)} g) exceeds the sum of ingredient masses (${totalMass.toFixed(1)} g). Check the yield, densities and quantities.`,
    });
  }
  if (finishedVolumeMl && !finishedMassG) {
    findings.push({
      code: "FINISHED_DENSITY_MISSING",
      severity: "info",
      message: "Finished-product density not provided; per-100 g values cannot be reported.",
    });
  }

  const retention: Partial<Record<NutrientId, Dec>> = {};
  for (const adj of input.adjustments ?? []) {
    const f = dec(adj.retainedFraction);
    if (f.lt(0) || f.gt(1)) {
      findings.push({ code: "ADJUSTMENT_INVALID", severity: "blocking", nutrientId: adj.nutrientId, message: `Retention for ${NUTRIENTS[adj.nutrientId].name} must be between 0 and 1.` });
      continue;
    }
    if (!adj.justification.trim()) {
      findings.push({ code: "ADJUSTMENT_UNJUSTIFIED", severity: "blocking", nutrientId: adj.nutrientId, message: "Every processing adjustment needs a documented justification." });
    }
    retention[adj.nutrientId] = f;
  }

  const nutrients = {} as Record<NutrientId, NutrientTotal>;
  for (const nid of nutrientIds) {
    const contributions: Contribution[] = [];
    const missing: string[] = [];
    let partial = dec(0);
    for (const line of input.ingredients) {
      const v = line.nutrients[nid];
      const mass = masses[line.lineId];
      if (!v || v.status === "unknown" || (v.amount === null && !ZERO_CONTRIBUTING.includes(v.status))) {
        missing.push(line.lineId);
        contributions.push({ lineId: line.lineId, name: line.name, amount: null, status: "missing" });
        continue;
      }
      if (mass === undefined) {
        missing.push(line.lineId);
        contributions.push({ lineId: line.lineId, name: line.name, amount: null, status: v.status });
        continue;
      }
      let amt: Dec;
      if (ZERO_CONTRIBUTING.includes(v.status) && (v.amount === null || dec(v.amount).isZero())) {
        amt = dec(0);
      } else {
        try {
          amt = mass.mul(amountPerGram(line, v));
        } catch (e) {
          missing.push(line.lineId);
          contributions.push({ lineId: line.lineId, name: line.name, amount: null, status: v.status });
          findings.push({ code: "NUTRIENT_BASIS_UNRESOLVED", severity: "blocking", lineId: line.lineId, nutrientId: nid, message: `${line.name} / ${NUTRIENTS[nid].name}: ${(e as Error).message}` });
          continue;
        }
      }
      if (v.status === "estimated") {
        findings.push({ code: "ESTIMATED_VALUE", severity: "warning", lineId: line.lineId, nutrientId: nid, message: `${line.name}: ${NUTRIENTS[nid].name} is an estimate and will be flagged on reports.` });
      }
      partial = partial.plus(amt);
      contributions.push({ lineId: line.lineId, name: line.name, amount: amt, status: v.status });
    }
    const f = retention[nid] ?? dec(1);
    const complete = missing.length === 0;
    if (!complete && NUTRIENTS[nid].fdaMandatory) {
      findings.push({
        code: "NUTRIENT_DATA_MISSING",
        severity: "blocking",
        nutrientId: nid,
        message: `${NUTRIENTS[nid].name} is unknown for ${missing.length} ingredient(s). Add supplier or lab data, or record an explicit zero with a source.`,
      });
    }
    nutrients[nid] = {
      nutrientId: nid,
      unit: NUTRIENTS[nid].unit,
      batchTotal: complete ? partial.mul(f) : null,
      knownPartialTotal: partial.mul(f),
      complete,
      missingLineIds: missing,
      contributions,
      retainedFraction: f,
    };
  }

  return {
    engineVersion: CALCULATION_ENGINE_VERSION,
    ingredientMassesG: masses,
    totalIngredientMassG: totalMass,
    finishedMassG,
    finishedVolumeMl,
    nutrients,
    findings,
  };
}

/** Nutrient amount in a portion of finished product given in mL (or g when mass-based). */
export function amountInPortion(result: CalculationResult, nid: NutrientId, portion: { value: DecInput; unit: Unit }): Dec | null {
  const t = result.nutrients[nid]?.batchTotal;
  if (t === null || t === undefined) return null;
  if (isMassUnit(portion.unit)) {
    if (!result.finishedMassG) return null;
    return t.div(result.finishedMassG).mul(toGrams(portion.value, portion.unit));
  }
  if (!result.finishedVolumeMl) return null;
  return t.div(result.finishedVolumeMl).mul(toMl(portion.value, portion.unit));
}
