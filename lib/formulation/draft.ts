import { CalculationResult, FormulationInput, NutrientValueInput, calculateFormulation, Finding } from "../calculations/engine";
import { dec } from "../decimal";
import { NutrientId } from "../nutrition/nutrients";
import { EnergyMethod } from "../regulatory/fda/calories";
import { buildNutritionFacts, FDA_MANDATORY_ORDER, NutritionFactsResult } from "../regulatory/fda/nutritionFacts";
import { BeverageCategory } from "../regulatory/fda/serving";
import { Unit, isMassUnit, toGrams } from "../units";
import { AllergenProfile, AllergenSummary, evaluateAllergens } from "../labeling/allergens";
import { DeclarationRole, StatementResult, generateIngredientStatement } from "../labeling/ingredientStatement";

/**
 * Serializable formulation draft used by the UI. Every number is stored as a decimal string.
 * `toEngineInput` is the only bridge to the calculation engine, so the UI never does nutrient math.
 */
export type AddedSugarClass = "added" | "not_added" | "unknown";
export type Verification = "suggested_match" | "confirmed_usda" | "user_provided" | "verified_supplier" | "lab_verified";

export interface IngredientProfile {
  id: string;
  name: string;
  source: "usda" | "custom";
  fdcId?: number;
  usdaDataType?: string;
  usdaDescription?: string;
  sourceNote?: string;
  densityGPerMl?: string;
  addedSugar: AddedSugarClass;
  verification: Verification;
  nutrients: Partial<Record<NutrientId, NutrientValueInput>>;
  warnings?: string[];
  /** Name used in the ingredient statement (common or usual name). Defaults to `name`. */
  declarationName?: string;
  subIngredients?: string;
  role?: DeclarationRole;
  preservativeFunction?: string;
  processingAidJustification?: string;
  allergens?: AllergenProfile;
  revision: number;
  updatedAt: string;
}

export interface DraftLine {
  lineId: string;
  name: string;
  quantity: string;
  unit: Unit | "";
  /** Snapshot of the profile used by this line, so later library edits never change it silently. */
  profile?: IngredientProfile;
}

/** A saved revision as listed in the history. The snapshot itself is fetched only when restored. */
export interface DraftRevision {
  revision: number;
  savedAt: string;
  note: string;
}

/** The stored working copy: a draft without its revision list. */
export type WorkingCopy = Omit<FormulationDraft, "history">;

export interface FormulationDraft {
  id: string;
  productName: string;
  brand: string;
  sku: string;
  category: BeverageCategory;
  notes: string;
  finishedYield: { kind: "volume" | "mass"; value: string; unit: Unit; finishedDensityGPerMl: string };
  container: { type: string; value: string; unit: Unit; word: string };
  energyMethod: EnergyMethod;
  lines: DraftLine[];
  labeling?: { statementOverride?: string; twoPercentRule?: boolean; labelWidthIn?: string };
  /** Fictional sample project: exports are always marked SAMPLE. */
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
  history: DraftRevision[];
}

export const CATEGORY_OPTIONS: { value: BeverageCategory | string; label: string; disabled?: boolean }[] = [
  { value: "sparkling", label: "Sparkling beverage" },
  { value: "still", label: "Still beverage" },
  { value: "energy", label: "Energy drink" },
  { value: "sports", label: "Sports drink" },
  { value: "electrolyte", label: "Electrolyte beverage" },
  { value: "juice", label: "Juice beverage" },
  { value: "tea", label: "Tea" },
  { value: "coffee", label: "Coffee beverage" },
  { value: "dairy", label: "Dairy-based beverage" },
  { value: "plant_based", label: "Plant-based beverage" },
  { value: "functional", label: "Functional beverage" },
  { value: "other", label: "Other conventional beverage" },
  { value: "alcohol", label: "Alcoholic beverage (in development)", disabled: true },
  { value: "hemp", label: "Hemp-derived cannabinoid beverage (in development)", disabled: true },
  { value: "cannabis", label: "Cannabis beverage (in development)", disabled: true },
];

/** Only the US FDA conventional-food rules are implemented. Others are listed as planned and cannot be chosen. */
export const JURISDICTION_OPTIONS: { value: string; label: string; disabled?: boolean }[] = [
  { value: "us_fda", label: "United States: FDA (conventional beverages)" },
  { value: "us_ttb", label: "United States: TTB alcohol labeling (planned)", disabled: true },
  { value: "us_state", label: "US state hemp and cannabis rules (planned)", disabled: true },
  { value: "ca", label: "Canada (not planned yet)", disabled: true },
];

export const CONTAINER_TYPES = [
  { value: "can", label: "Can", word: "can" },
  { value: "bottle", label: "Bottle", word: "bottle" },
  { value: "glass_bottle", label: "Glass bottle", word: "bottle" },
  { value: "pouch", label: "Pouch", word: "pouch" },
  { value: "carton", label: "Carton", word: "carton" },
  { value: "other", label: "Other container", word: "container" },
];

export const CONTAINER_PRESETS: { value: string; unit: Unit; label: string }[] = [
  ...["2", "4", "8", "8.4", "10", "12", "12.7", "16", "16.9", "19.2", "24", "32"].map((v) => ({ value: v, unit: "fl_oz_us" as Unit, label: `${v} fl oz` })),
  ...["250", "330", "355", "500", "750"].map((v) => ({ value: v, unit: "mL" as Unit, label: `${v} mL` })),
  { value: "1", unit: "L", label: "1 L" },
];

export const UNIT_OPTIONS: { value: Unit; label: string }[] = [
  { value: "kg", label: "kg" }, { value: "g", label: "g" }, { value: "mg", label: "mg" },
  { value: "lb", label: "lb" }, { value: "oz", label: "oz (weight)" },
  { value: "L", label: "L" }, { value: "mL", label: "mL" }, { value: "gal_us", label: "US gal" },
  { value: "qt_us", label: "US qt" }, { value: "pt_us", label: "US pt" }, { value: "fl_oz_us", label: "US fl oz" },
];

export const unitLabel = (u: Unit | "") => UNIT_OPTIONS.find((o) => o.value === u)?.label ?? u;

export const ADDED_SUGAR_OPTIONS: { value: AddedSugarClass; label: string }[] = [
  { value: "unknown", label: "Not classified yet" },
  { value: "added", label: "Yes, added sugars" },
  { value: "not_added", label: "No, not added sugars" },
];

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function emptyDraft(): FormulationDraft {
  const now = new Date().toISOString();
  return {
    id: newId(),
    productName: "",
    brand: "",
    sku: "",
    category: "sparkling",
    notes: "",
    finishedYield: { kind: "volume", value: "", unit: "L", finishedDensityGPerMl: "" },
    container: { type: "can", value: "12", unit: "fl_oz_us", word: "can" },
    energyMethod: "GENERAL_FACTORS_4_4_9",
    lines: [],
    createdAt: now,
    updatedAt: now,
    history: [],
  };
}

/** A new custom ingredient: every nutrient starts unknown, nothing defaults to zero. */
export function blankProfile(name = ""): IngredientProfile {
  return {
    id: newId(),
    name,
    source: "custom",
    addedSugar: "unknown",
    verification: "user_provided",
    nutrients: {},
    revision: 0,
    updatedAt: new Date().toISOString(),
  };
}

/** Nutrients an ingredient record carries: every mandatory declaration except calories, which are calculated. */
export const INGREDIENT_NUTRIENTS: NutrientId[] = FDA_MANDATORY_ORDER.filter((n) => n !== "energy");

/** Applies the user's added-sugar classification when the source does not report added sugars. */
export function resolveAddedSugars(p: IngredientProfile): NutrientValueInput | undefined {
  const reported = p.nutrients.added_sugars;
  if (reported && reported.status !== "unknown") return reported;
  const total = p.nutrients.total_sugars;
  if (p.addedSugar === "not_added") {
    return { amount: "0", per: total?.per ?? { value: 100, unit: "g" }, status: "explicit_zero", source: "Classified by user as not an added sugar" };
  }
  if (p.addedSugar === "added" && total && total.status !== "unknown") {
    return { ...total, source: `${total.source ?? p.name}; all sugars classified as added by user` };
  }
  return { amount: null, per: total?.per ?? { value: 100, unit: "g" }, status: "unknown" };
}

/** True when any nutrient the label needs is missing or unknown on this ingredient record. */
export function hasUnknownNutrients(p: IngredientProfile): boolean {
  return INGREDIENT_NUTRIENTS.some((n) => {
    const v = n === "added_sugars" ? resolveAddedSugars(p) : p.nutrients[n];
    return !v || v.status === "unknown";
  });
}

/** The only draft fields the calculation reads. Product name, notes and similar never trigger a recalculation. */
export type ComputeInput = Pick<FormulationDraft, "lines" | "finishedYield" | "container" | "category" | "energyMethod" | "labeling">;

export interface DraftComputation {
  input: FormulationInput;
  facts: NutritionFactsResult | null;
  findings: Finding[];
  coverage: { complete: number; total: number };
  formulaPercent: Record<string, string | null>;
  massG: Record<string, string | null>;
  calculation: CalculationResult | null;
  statement: StatementResult;
  allergens: AllergenSummary;
  /** Findings for the ingredient statement and allergen declaration (separate from the panel). */
  labelingFindings: Finding[];
}

export function computeDraft(d: ComputeInput): DraftComputation {
  const pre: Finding[] = [];
  const input: FormulationInput = {
    ingredients: d.lines.map((l) => {
      const p = l.profile;
      if (!p) pre.push({ code: "INGREDIENT_UNMATCHED", severity: "blocking", lineId: l.lineId, message: `${l.name || "Unnamed line"}: match it to a USDA or custom ingredient.` });
      else if (p.verification === "suggested_match") pre.push({ code: "MATCH_UNCONFIRMED", severity: "blocking", lineId: l.lineId, message: `${l.name}: the suggested match "${p.name}" has not been confirmed.` });
      if (p && p.addedSugar === "unknown" && (!p.nutrients.added_sugars || p.nutrients.added_sugars.status === "unknown"))
        pre.push({ code: "ADDED_SUGAR_UNCLASSIFIED", severity: "warning", lineId: l.lineId, message: `${l.name}: say whether its sugars are added sugars.` });
      const nutrients = p ? { ...p.nutrients, added_sugars: resolveAddedSugars(p) } : {};
      return {
        lineId: l.lineId,
        ingredientVersionId: p ? `${p.id}@${p.revision}` : "unmatched",
        name: l.name || "Unnamed line",
        quantity: { value: l.quantity === "" ? "NaN" : l.quantity, unit: (l.unit || "g") as Unit },
        densityGPerMl: p?.densityGPerMl || undefined,
        nutrients,
      };
    }),
    finishedYield: {
      kind: d.finishedYield.kind,
      value: d.finishedYield.value || "0",
      unit: d.finishedYield.unit,
      finishedDensityGPerMl: d.finishedYield.finishedDensityGPerMl || undefined,
    },
  };

  for (const l of d.lines) {
    if (!l.unit) pre.push({ code: "LINE_UNIT_MISSING", severity: "blocking", lineId: l.lineId, message: `${l.name || "Unnamed line"}: choose a unit.` });
    if (l.quantity === "" || isNaN(Number(l.quantity))) pre.push({ code: "LINE_QUANTITY_INVALID", severity: "blocking", lineId: l.lineId, message: `${l.name || "Unnamed line"}: enter a quantity.` });
  }
  if (d.lines.length === 0) pre.push({ code: "NO_INGREDIENTS", severity: "blocking", message: "Add at least one ingredient." });
  if (!d.finishedYield.value) pre.push({ code: "FINISHED_YIELD_MISSING", severity: "blocking", message: "Enter the finished batch yield." });

  // Lines with invalid quantities or no unit would make the engine throw; they are excluded from the
  // run and already carry blocking findings, so final export stays disabled.
  const valid = { ...input, ingredients: input.ingredients.filter((i, idx) => !isNaN(Number(i.quantity.value)) && d.lines[idx].unit !== "") };
  let facts: NutritionFactsResult | null = null;
  let calculation: CalculationResult | null = null;
  let findings: Finding[] = [...pre];
  const massG: Record<string, string | null> = {};
  const formulaPercent: Record<string, string | null> = {};
  try {
    const calc = calculateFormulation(valid, INGREDIENT_NUTRIENTS);
    calculation = calc;
    for (const l of d.lines) massG[l.lineId] = calc.ingredientMassesG[l.lineId]?.toString() ?? null;
    const allMass = d.lines.every((l) => massG[l.lineId] !== null);
    for (const l of d.lines) formulaPercent[l.lineId] = allMass && calc.totalIngredientMassG.gt(0) && massG[l.lineId] ? dec(massG[l.lineId]!).div(calc.totalIngredientMassG).mul(100).toString() : null;
    if (d.lines.length && d.finishedYield.value && Number(d.container.value) > 0) {
      facts = buildNutritionFacts({ calculation: calc, category: d.category, container: { value: d.container.value, unit: d.container.unit, word: d.container.word }, energyMethod: d.energyMethod });
      findings = [...pre, ...facts.findings];
    } else {
      findings = [...pre, ...calc.findings];
    }
  } catch (e) {
    findings.push({ code: "CALCULATION_ERROR", severity: "blocking", message: (e as Error).message });
  }

  // De-duplicate identical messages (engine and panel can report the same thing).
  const seen = new Set<string>();
  findings = findings.filter((f) => (seen.has(f.code + f.message) ? false : (seen.add(f.code + f.message), true)));

  const complete = d.lines.filter((l) => l.profile && l.profile.verification !== "suggested_match" && !hasUnknownNutrients(l.profile)).length;

  const statement = generateIngredientStatement(
    d.lines.filter((l) => l.profile).map((l) => ({
      lineId: l.lineId,
      name: l.profile!.name,
      massG: massG[l.lineId] ?? null,
      declarationName: l.profile!.declarationName,
      subIngredients: l.profile!.subIngredients,
      role: l.profile!.role,
      preservativeFunction: l.profile!.preservativeFunction,
      processingAidJustification: l.profile!.processingAidJustification,
    })),
    { twoPercentRule: d.labeling?.twoPercentRule },
  );
  const allergens = evaluateAllergens(d.lines.filter((l) => l.profile).map((l) => ({ lineId: l.lineId, name: l.profile!.name, allergens: l.profile!.allergens })));
  const labelingFindings = [...statement.findings, ...allergens.findings];
  if (d.lines.some((l) => !l.profile)) labelingFindings.push({ code: "STATEMENT_INCOMPLETE", severity: "blocking", message: "Match every ingredient before the ingredient statement can be generated." });
  if (d.labeling?.statementOverride && statement.text && d.labeling.statementOverride.trim() !== statement.text) {
    labelingFindings.push({ code: "STATEMENT_EDITED", severity: "warning", message: "The ingredient statement was edited by hand and differs from the generated one. Review the difference." });
  }

  return { input, facts, findings, coverage: { complete, total: d.lines.length }, formulaPercent, massG, calculation, statement, allergens, labelingFindings };
}

/** Grams of a line, for display; null when it needs a density. */
export function lineMassG(l: DraftLine): string | null {
  try {
    if (!l.unit || l.quantity === "") return null;
    if (isMassUnit(l.unit)) return toGrams(l.quantity, l.unit).toString();
    if (!l.profile?.densityGPerMl) return null;
    return toGrams(l.quantity, l.unit, l.profile.densityGPerMl).toString();
  } catch {
    return null;
  }
}
