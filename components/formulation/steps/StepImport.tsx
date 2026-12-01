"use client";
import { CATEGORY_OPTIONS, JURISDICTION_OPTIONS, UNIT_OPTIONS, newId, type DraftLine, type FormulationDraft } from "@/lib/formulation/draft";
import type { ImportLine, ImportPreview } from "@/lib/imports/batchSheet";
import type { BeverageCategory } from "@/lib/regulatory/fda/serving";
import { isMassUnit, type Unit } from "@/lib/units";
import { Card, Field, Input, Select } from "@/components/shared/ui";
import { ImportPanel } from "../ImportPanel";
import type { UpdateDraft } from "../types";

const yieldKind = (unit: string) => (isMassUnit(unit) ? "mass" : "volume");

/** Stage 1: product details and the batch sheet import. */
export function StepImport({ draft, update, onDone }: { draft: FormulationDraft; update: UpdateDraft; onDone: () => void }) {
  const useLines = (lines: ImportLine[], meta: ImportPreview["metadata"], mode: "replace" | "append") => {
    const newLines: DraftLine[] = lines.map((l) => ({ lineId: newId(), name: l.name, quantity: l.quantity ?? "", unit: l.unit ?? "" }));
    update((d) => ({
      lines: mode === "replace" ? newLines : [...d.lines, ...newLines],
      productName: d.productName || meta.productName || "",
      finishedYield: !d.finishedYield.value && meta.batchYield
        ? { ...d.finishedYield, kind: yieldKind(meta.batchYield.unit), value: meta.batchYield.value, unit: meta.batchYield.unit }
        : d.finishedYield,
    }));
    onDone();
  };
  const addBlankLine = () => {
    const line: DraftLine = { lineId: newId(), name: "", quantity: "", unit: "kg" };
    update((d) => ({ lines: [...d.lines, line] }));
    onDone();
  };
  const setYield = (patch: Partial<FormulationDraft["finishedYield"]>) => update((d) => ({ finishedYield: { ...d.finishedYield, ...patch } }));
  const isMass = draft.finishedYield.kind === "mass";
  return (
    <>
      <Card title="Product">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Product name"><Input value={draft.productName} onChange={(e) => update({ productName: e.target.value })} placeholder="Lemon Lime Sparkling Water" /></Field>
          <Field label="Brand or client (optional)"><Input value={draft.brand} onChange={(e) => update({ brand: e.target.value })} /></Field>
          <Field label="SKU (optional)"><Input value={draft.sku} onChange={(e) => update({ sku: e.target.value })} /></Field>
          <Field label="Beverage category">
            <Select value={draft.category} onChange={(e) => update({ category: e.target.value as BeverageCategory })}>
              {CATEGORY_OPTIONS.map((c) => <option key={c.value} value={c.value} disabled={c.disabled}>{c.label}</option>)}
            </Select>
          </Field>
          <Field label="Jurisdiction" hint="Other rule sets are not available yet.">
            <Select value="us_fda" onChange={() => undefined}>
              {JURISDICTION_OPTIONS.map((j) => <option key={j.value} value={j.value} disabled={j.disabled}>{j.label}</option>)}
            </Select>
          </Field>
          <Field label="Finished batch yield" hint="The verified finished amount, not the sum of the ingredients.">
            <div className="flex gap-2">
              <Input inputMode="decimal" value={draft.finishedYield.value} onChange={(e) => setYield({ value: e.target.value })} />
              <Select className="w-28" value={draft.finishedYield.unit} onChange={(e) => setYield({ unit: e.target.value as Unit, kind: yieldKind(e.target.value) })}>
                {UNIT_OPTIONS.filter((u) => u.value !== "mg").map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </Select>
            </div>
          </Field>
          <Field label={`Finished product density (g/mL)${isMass ? "" : ", optional"}`} hint={isMass ? "Needed to convert a mass yield to servings by volume." : "Lets the review show per-100 g values."}>
            <Input inputMode="decimal" value={draft.finishedYield.finishedDensityGPerMl} onChange={(e) => setYield({ finishedDensityGPerMl: e.target.value })} />
          </Field>
          <Field label="Notes (optional)" className="sm:col-span-2 lg:col-span-3"><Input value={draft.notes} onChange={(e) => update({ notes: e.target.value })} /></Field>
        </div>
      </Card>
      <ImportPanel onUse={useLines} />
      <p className="text-sm text-muted">No batch sheet? <button type="button" className="font-semibold text-primary underline" onClick={addBlankLine}>Enter ingredients manually</button>.</p>
    </>
  );
}
