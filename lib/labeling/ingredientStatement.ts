import type { Finding } from "../calculations/engine";
import { Dec, dec } from "../decimal";

/**
 * Ingredient statement: 21 CFR 101.4 (common or usual names, descending order of predominance by
 * weight), with the declaration rules for flavors, colors and chemical preservatives in 101.22.
 * Classification (flavor, color, preservative, processing aid) comes from the ingredient record;
 * nothing is exempted automatically because of a low inclusion rate.
 */
export type DeclarationRole = "standard" | "flavor" | "color" | "preservative" | "processing_aid";

export interface StatementLineInput {
  lineId: string;
  name: string;
  massG: string | null;
  declarationName?: string;
  subIngredients?: string;
  role?: DeclarationRole;
  preservativeFunction?: string;
  processingAidJustification?: string;
}

export interface StatementResult {
  text: string | null;
  items: { name: string; massG: string; percent: string; lineIds: string[]; note?: string }[];
  excluded: { name: string; reason: string }[];
  findings: Finding[];
  sources: string[];
}

export interface StatementOptions {
  /** 101.4(a)(2): ingredients at 2% or less may follow "Contains 2% or less of". Off by default. */
  twoPercentRule?: boolean;
}

export function generateIngredientStatement(lines: StatementLineInput[], opts: StatementOptions = {}): StatementResult {
  const findings: Finding[] = [];
  const excluded: StatementResult["excluded"] = [];
  const groups = new Map<string, { name: string; mass: Dec; lineIds: string[]; sub?: string; role: DeclarationRole; fn?: string }>();
  let unordered = false;

  for (const l of lines) {
    const role = l.role ?? "standard";
    const name = (l.declarationName || l.name).trim();
    if (!name) continue;
    if (role === "processing_aid") {
      if (!l.processingAidJustification?.trim()) {
        findings.push({ code: "PROCESSING_AID_UNJUSTIFIED", severity: "blocking", lineId: l.lineId, message: `${name}: explain why it qualifies as a processing aid under 21 CFR 101.100(a)(3), or declare it.` });
      } else {
        excluded.push({ name, reason: `Processing aid: ${l.processingAidJustification.trim()}` });
        continue;
      }
    }
    if (l.massG === null) {
      unordered = true;
      findings.push({ code: "STATEMENT_MASS_UNKNOWN", severity: "blocking", lineId: l.lineId, message: `${name}: its weight is unknown (add a density or a weight), so the ingredient order cannot be determined.` });
      continue;
    }
    if (role === "preservative" && !l.preservativeFunction?.trim()) {
      findings.push({ code: "PRESERVATIVE_FUNCTION_MISSING", severity: "blocking", lineId: l.lineId, message: `${name}: chemical preservatives must be followed by their function, e.g. "(preservative)" or "to preserve freshness" (21 CFR 101.22(j)).` });
    }
    if (role === "color") {
      findings.push({ code: "COLOR_DECLARATION_REVIEW", severity: "warning", lineId: l.lineId, message: `${name}: check that the color additive is declared by its specific or listed name (21 CFR 101.22(k)).` });
    }
    if (/proprietary|blend/i.test(name) && !l.subIngredients?.trim()) {
      findings.push({ code: "BLEND_UNDISCLOSED", severity: "warning", lineId: l.lineId, message: `${name}: compound or proprietary blends must list their components in parentheses unless an exemption applies. Needs review.` });
    }
    const key = `${name.toLowerCase()}|${(l.subIngredients ?? "").trim().toLowerCase()}|${role}`;
    const g = groups.get(key) ?? { name, mass: dec(0), lineIds: [], sub: l.subIngredients?.trim() || undefined, role, fn: l.preservativeFunction?.trim() || undefined };
    g.mass = g.mass.plus(l.massG);
    g.lineIds.push(l.lineId);
    groups.set(key, g);
  }

  const total = [...groups.values()].reduce((s, g) => s.plus(g.mass), dec(0));
  const sorted = [...groups.values()].sort((a, b) => b.mass.cmp(a.mass));
  const items = sorted.map((g) => ({
    name: g.name,
    massG: g.mass.toString(),
    percent: total.gt(0) ? g.mass.div(total).mul(100).toString() : "0",
    lineIds: g.lineIds,
    note: g.role !== "standard" ? g.role : undefined,
  }));
  const render = (g: (typeof sorted)[number]) => {
    let s = g.name;
    if (g.sub) s += ` (${g.sub})`;
    if (g.role === "preservative" && g.fn) s += ` (${g.fn})`;
    return s;
  };

  let text: string | null = null;
  if (!unordered && sorted.length) {
    if (opts.twoPercentRule) {
      const major = sorted.filter((g) => g.mass.div(total).mul(100).gt(2));
      const minor = sorted.filter((g) => !g.mass.div(total).mul(100).gt(2));
      text = `Ingredients: ${major.map(render).join(", ")}${minor.length ? `${major.length ? ", " : ""}Contains 2% or less of ${minor.map(render).join(", ")}` : ""}.`;
    } else {
      text = `Ingredients: ${sorted.map(render).join(", ")}.`;
    }
  }
  const sources = ["21 CFR 101.4", "21 CFR 101.22"];
  if (opts.twoPercentRule) sources.push("21 CFR 101.4(a)(2)");
  if (excluded.length) sources.push("21 CFR 101.100(a)(3)");
  return { text, items, excluded, findings, sources };
}
