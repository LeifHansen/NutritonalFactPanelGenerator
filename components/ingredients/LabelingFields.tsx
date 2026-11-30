"use client";
import { IngredientProfile } from "@/lib/formulation/draft";
import { ALLERGENS, AllergenStatus } from "@/lib/labeling/allergens";
import { DeclarationRole } from "@/lib/labeling/ingredientStatement";
import { Field, Input, Select } from "@/components/shared/ui";

/** Ingredient-statement and allergen details for an ingredient record. */
export function LabelingFields({ p, onChange }: { p: IngredientProfile; onChange: (p: IngredientProfile) => void }) {
  const role = p.role ?? "standard";
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Name on ingredient statement" hint="Common or usual name, e.g. Natural Flavor">
          <Input value={p.declarationName ?? ""} placeholder={p.name} onChange={(e) => onChange({ ...p, declarationName: e.target.value })} />
        </Field>
        <Field label="Declaration type">
          <Select value={role} onChange={(e) => onChange({ ...p, role: e.target.value as DeclarationRole })}>
            <option value="standard">Ingredient</option>
            <option value="flavor">Flavor</option>
            <option value="color">Color additive</option>
            <option value="preservative">Chemical preservative</option>
            <option value="processing_aid">Processing aid (not declared)</option>
          </Select>
        </Field>
        {role === "preservative" && (
          <Field label="Function statement" hint={`e.g. "preservative" or "to preserve freshness"`}>
            <Input value={p.preservativeFunction ?? ""} onChange={(e) => onChange({ ...p, preservativeFunction: e.target.value })} />
          </Field>
        )}
        {role === "processing_aid" && (
          <Field label="Why it is a processing aid" hint="21 CFR 101.100(a)(3). Required.">
            <Input value={p.processingAidJustification ?? ""} onChange={(e) => onChange({ ...p, processingAidJustification: e.target.value })} />
          </Field>
        )}
        <Field label="Sub-ingredients (optional)" hint="Shown in parentheses after the name">
          <Input value={p.subIngredients ?? ""} onChange={(e) => onChange({ ...p, subIngredients: e.target.value })} />
        </Field>
      </div>
      <fieldset>
        <legend className="mb-1 text-xs font-medium text-slate-600">Major allergens (from the supplier allergen statement)</legend>
        <div className="grid gap-x-4 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
          {ALLERGENS.map((a) => {
            const v = p.allergens?.[a.id] ?? { status: "unknown" as AllergenStatus };
            const set = (patch: Partial<typeof v>) => onChange({ ...p, allergens: { ...p.allergens, [a.id]: { ...v, ...patch } } });
            return (
              <div key={a.id} className="flex items-center gap-2 text-sm">
                <span className="w-36 shrink-0">{a.label}</span>
                <Select aria-label={`${a.label} allergen status`} className="w-32" value={v.status} onChange={(e) => set({ status: e.target.value as AllergenStatus })}>
                  <option value="unknown">Unknown</option>
                  <option value="free_from">Not present</option>
                  <option value="contains">Contains</option>
                </Select>
                {a.specific && v.status === "contains" && (
                  <Input aria-label={`${a.label} ${a.specificHint}`} placeholder={a.specificHint} value={v.specific ?? ""} onChange={(e) => set({ specific: e.target.value })} />
                )}
              </div>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
