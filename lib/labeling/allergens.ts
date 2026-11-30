import type { Finding } from "../calculations/engine";

/**
 * Major food allergens: FD&C Act 201(qq) and 403(w) (21 U.S.C. 321(qq), 343(w)), as amended by
 * FALCPA (2004) and the FASTER Act (2021, sesame). The "Contains" statement names the food source;
 * tree nuts, fish and crustacean shellfish must name the specific type or species.
 * Precautionary ("may contain") statements are never generated: they need a manufacturing risk
 * assessment, not formula data.
 */
export const ALLERGENS = [
  { id: "milk", label: "Milk", statement: "Milk", specific: false },
  { id: "eggs", label: "Eggs", statement: "Egg", specific: false },
  { id: "fish", label: "Fish", statement: "", specific: true, specificHint: "species, e.g. cod" },
  { id: "crustacean_shellfish", label: "Crustacean shellfish", statement: "", specific: true, specificHint: "species, e.g. shrimp" },
  { id: "tree_nuts", label: "Tree nuts", statement: "", specific: true, specificHint: "type, e.g. almond" },
  { id: "peanuts", label: "Peanuts", statement: "Peanuts", specific: false },
  { id: "wheat", label: "Wheat", statement: "Wheat", specific: false },
  { id: "soybeans", label: "Soybeans", statement: "Soy", specific: false },
  { id: "sesame", label: "Sesame", statement: "Sesame", specific: false },
] as const;

export type AllergenId = (typeof ALLERGENS)[number]["id"];
export type AllergenStatus = "contains" | "free_from" | "unknown";
export type AllergenProfile = Partial<Record<AllergenId, { status: AllergenStatus; specific?: string }>>;

export const ALLERGEN_SOURCE = "FD&C Act sec. 403(w) (21 U.S.C. 343(w)) as amended by FALCPA and the FASTER Act";

export interface AllergenLineInput {
  lineId: string;
  name: string;
  allergens?: AllergenProfile;
  /** Excluded from the statement (e.g. a processing aid) but still evaluated for allergens. */
}

export interface AllergenSummary {
  contains: { id: AllergenId; label: string; specifics: string[]; lines: string[] }[];
  unknown: { lineId: string; name: string; allergens: string[] }[];
  statement: string | null;
  findings: Finding[];
}

export function evaluateAllergens(lines: AllergenLineInput[]): AllergenSummary {
  const findings: Finding[] = [];
  const contains = new Map<AllergenId, { specifics: Set<string>; lines: Set<string> }>();
  const unknown: AllergenSummary["unknown"] = [];

  for (const l of lines) {
    const unk: string[] = [];
    for (const a of ALLERGENS) {
      const v = l.allergens?.[a.id];
      if (!v || v.status === "unknown") {
        unk.push(a.label);
        continue;
      }
      if (v.status === "contains") {
        const entry = contains.get(a.id) ?? { specifics: new Set(), lines: new Set() };
        entry.lines.add(l.name);
        if (a.specific) {
          const s = v.specific?.trim();
          if (s) entry.specifics.add(s.toLowerCase());
          else findings.push({ code: "ALLERGEN_SPECIFIC_MISSING", severity: "blocking", lineId: l.lineId, message: `${l.name}: name the ${a.specificHint?.split(",")[0]} of ${a.label.toLowerCase()} (required in the allergen declaration).` });
        }
        contains.set(a.id, entry);
      }
    }
    if (unk.length) {
      unknown.push({ lineId: l.lineId, name: l.name, allergens: unk });
      findings.push({ code: "ALLERGEN_STATUS_UNKNOWN", severity: "warning", lineId: l.lineId, message: `${l.name}: allergen status unknown for ${unk.length === ALLERGENS.length ? "all nine major allergens" : unk.join(", ")}. Get a supplier allergen statement.` });
    }
  }

  const list = ALLERGENS.filter((a) => contains.has(a.id)).map((a) => {
    const e = contains.get(a.id)!;
    return { id: a.id, label: a.label, specifics: [...e.specifics].sort(), lines: [...e.lines] };
  });
  const words = list.flatMap((c) => {
    const a = ALLERGENS.find((x) => x.id === c.id)!;
    return a.specific ? c.specifics.map(titleCase) : [a.statement];
  });
  return {
    contains: list,
    unknown,
    statement: words.length ? `Contains: ${words.join(", ")}.` : null,
    findings,
  };
}

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());
