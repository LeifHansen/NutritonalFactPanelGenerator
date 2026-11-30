"use client";
import { useState } from "react";
import { IngredientProfile, AddedSugarClass, newId } from "@/lib/formulation/draft";
import { NUTRIENTS, NutrientId, ValueStatus } from "@/lib/nutrition/nutrients";
import { FDA_MANDATORY_ORDER } from "@/lib/regulatory/fda/nutritionFacts";
import { Unit } from "@/lib/units";
import { Button, Field, Input, Select } from "@/components/shared/ui";
import { LabelingFields } from "./LabelingFields";

const EDIT_NUTRIENTS: NutrientId[] = FDA_MANDATORY_ORDER.filter((n) => n !== "energy");

const STATUS_OPTIONS: { value: ValueStatus; label: string }[] = [
  { value: "unknown", label: "Unknown" },
  { value: "supplier_declared", label: "Supplier declared" },
  { value: "analytical", label: "Lab measured" },
  { value: "database_derived", label: "Database" },
  { value: "calculated", label: "Calculated" },
  { value: "estimated", label: "Estimate" },
  { value: "explicit_zero", label: "Zero (documented)" },
  { value: "below_detection_limit", label: "Below detection limit" },
  { value: "not_applicable", label: "Not applicable" },
];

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

/**
 * Manual ingredient entry. Every nutrient starts as Unknown; the user enters a value with a
 * status or explicitly records zero. Nothing defaults to zero.
 */
export function IngredientEditor({ initial, onSave, onCancel, saveLabel = "Save ingredient" }: { initial: IngredientProfile; onSave: (p: IngredientProfile) => void; onCancel?: () => void; saveLabel?: string }) {
  const firstBasis = Object.values(initial.nutrients)[0]?.per;
  const [p, setP] = useState<IngredientProfile>(initial);
  const [basisValue, setBasisValue] = useState(String(firstBasis?.value ?? 100));
  const [basisUnit, setBasisUnit] = useState<Unit>((firstBasis?.unit as Unit) ?? "g");
  const [error, setError] = useState("");

  const setNutrient = (n: NutrientId, patch: { amount?: string; status?: ValueStatus }) => {
    const cur = p.nutrients[n] ?? { amount: null, per: { value: basisValue, unit: basisUnit }, status: "unknown" as ValueStatus };
    let amount = patch.amount !== undefined ? (patch.amount === "" ? null : patch.amount) : (cur.amount as string | null);
    let status = patch.status ?? cur.status;
    if (patch.amount !== undefined && patch.amount !== "" && status === "unknown") status = "supplier_declared";
    if (patch.status === "explicit_zero") amount = "0";
    if (patch.status === "unknown") amount = null;
    setP({ ...p, nutrients: { ...p.nutrients, [n]: { ...cur, amount, status } } });
  };

  const save = () => {
    if (!p.name.trim()) return setError("Give the ingredient a name.");
    if (!(Number(basisValue) > 0)) return setError("The reference amount must be greater than zero.");
    if ((basisUnit === "mL" || basisUnit === "L") && !p.densityGPerMl) return setError("Values per volume need a density.");
    if (p.densityGPerMl && !(Number(p.densityGPerMl) > 0)) return setError("Density must be a positive number.");
    for (const n of EDIT_NUTRIENTS) {
      const v = p.nutrients[n];
      if (v && v.amount !== null && (isNaN(Number(v.amount)) || Number(v.amount) < 0)) return setError(`${NUTRIENTS[n].name} must be a non-negative number.`);
      if (v && v.status !== "unknown" && v.status !== "explicit_zero" && v.status !== "not_applicable" && v.status !== "below_detection_limit" && v.amount === null)
        return setError(`${NUTRIENTS[n].name}: enter a value or set it to Unknown.`);
    }
    const nutrients: IngredientProfile["nutrients"] = {};
    for (const n of EDIT_NUTRIENTS) {
      const v = p.nutrients[n];
      nutrients[n] = v ? { ...v, per: { value: basisValue, unit: basisUnit } } : { amount: null, per: { value: basisValue, unit: basisUnit }, status: "unknown" };
    }
    setError("");
    onSave({ ...p, name: p.name.trim(), nutrients });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Ingredient name" className="lg:col-span-2">
          <Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} placeholder="e.g. Natural lemon flavor WONF" />
        </Field>
        <Field label="Source / document" hint="Supplier spec sheet, revision, date">
          <Input value={p.sourceNote ?? ""} onChange={(e) => setP({ ...p, sourceNote: e.target.value })} />
        </Field>
        <Field label="Density (g/mL)" hint="Needed if used by volume">
          <Input inputMode="decimal" value={p.densityGPerMl ?? ""} onChange={(e) => setP({ ...p, densityGPerMl: e.target.value })} />
        </Field>
        <Field label="Are its sugars added sugars?">
          <Select value={p.addedSugar} onChange={(e) => setP({ ...p, addedSugar: e.target.value as AddedSugarClass })}>
            <option value="unknown">Not classified yet</option>
            <option value="added">Yes, added sugars</option>
            <option value="not_added">No, not added sugars</option>
          </Select>
        </Field>
        <Field label="Values are per">
          <div className="flex gap-2">
            <Input inputMode="decimal" value={basisValue} onChange={(e) => setBasisValue(e.target.value)} className="w-24" />
            <Select value={basisUnit} onChange={(e) => setBasisUnit(e.target.value as Unit)} className="w-24">
              <option value="g">g</option>
              <option value="kg">kg</option>
              <option value="mL">mL</option>
            </Select>
          </div>
        </Field>
      </div>

      <div tabIndex={0} role="region" aria-label="Nutrient entry table (scrolls sideways)" className="relative overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-1 font-medium">Nutrient</th>
              <th className="py-1 font-medium">Amount</th>
              <th className="py-1 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {EDIT_NUTRIENTS.map((n) => {
              const v = p.nutrients[n];
              return (
                <tr key={n} className="border-t border-line">
                  <td className="py-1 pr-2">{NUTRIENTS[n].name}</td>
                  <td className="py-1 pr-2">
                    <div className="flex items-center gap-1">
                      <Input aria-label={`${NUTRIENTS[n].name} amount`} inputMode="decimal" className="w-28" value={v?.amount === null || v?.amount === undefined ? "" : String(v.amount)} onChange={(e) => setNutrient(n, { amount: e.target.value })} />
                      <span className="text-xs text-muted">{NUTRIENTS[n].unit}</span>
                    </div>
                  </td>
                  <td className="py-1">
                    <Select aria-label={`${NUTRIENTS[n].name} status`} value={v?.status ?? "unknown"} onChange={(e) => setNutrient(n, { status: e.target.value as ValueStatus })} className="w-48">
                      {STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </Select>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">Leave a nutrient as Unknown if you do not have data. Unknown values block the final label; they are never treated as zero.</p>
      </div>

      <details className="rounded-md border border-line bg-white p-3" open={Boolean(p.allergens || p.role)}>
        <summary className="cursor-pointer text-sm font-medium">Labeling: ingredient statement and allergens</summary>
        <div className="mt-3"><LabelingFields p={p} onChange={setP} /></div>
      </details>

      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button variant="primary" onClick={save}>{saveLabel}</Button>
        {onCancel && <Button onClick={onCancel}>Cancel</Button>}
      </div>
    </div>
  );
}
