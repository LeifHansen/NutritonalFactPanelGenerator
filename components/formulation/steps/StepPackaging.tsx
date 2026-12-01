"use client";
import { CONTAINER_PRESETS, CONTAINER_TYPES, UNIT_OPTIONS, type FormulationDraft } from "@/lib/formulation/draft";
import type { NutritionFactsResult } from "@/lib/regulatory/fda/nutritionFacts";
import type { Unit } from "@/lib/units";
import { Card, Field, Input, Select, cx } from "@/components/shared/ui";
import { fmt } from "../format";
import type { UpdateDraft } from "../types";

const FILL_UNITS = UNIT_OPTIONS.filter((u) => ["mL", "L", "fl_oz_us"].includes(u.value));

/** Stage 3: container and the serving size the rules derive from it. */
export function StepPackaging({ draft, update, facts }: { draft: FormulationDraft; update: UpdateDraft; facts: NutritionFactsResult | null }) {
  const c = draft.container;
  const s = facts?.serving;
  const setContainer = (patch: Partial<FormulationDraft["container"]>) => update((d) => ({ container: { ...d.container, ...patch } }));
  return (
    <Card title="Packaging">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Container type">
            <Select value={c.type} onChange={(e) => { const t = CONTAINER_TYPES.find((x) => x.value === e.target.value)!; setContainer({ type: t.value, word: t.word }); }}>
              {CONTAINER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Exact fill volume" hint="Use the manufacturer-specified fill.">
            <div className="flex gap-2">
              <Input inputMode="decimal" value={c.value} onChange={(e) => setContainer({ value: e.target.value })} />
              <Select className="w-28" value={c.unit} onChange={(e) => setContainer({ unit: e.target.value as Unit })}>
                {FILL_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </Select>
            </div>
          </Field>
          <Field label="Word used on label" hint={`Serving size reads "1 ${c.word || "container"}" for single-serving packages.`}>
            <Input value={c.word} onChange={(e) => setContainer({ word: e.target.value })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-1">
          {CONTAINER_PRESETS.map((p) => (
            <button key={p.label} onClick={() => setContainer({ value: p.value, unit: p.unit })} className={cx("rounded-md border px-2 py-1 text-xs", c.value === p.value && c.unit === p.unit ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-canvas")}>
              {p.label}
            </button>
          ))}
        </div>
        {s ? (
          <div className="rounded-md bg-canvas p-3 text-sm">
            <p>
              Container holds <b>{fmt(s.containerMl.toString(), 1)} mL</b>, which is <b>{fmt(s.percentOfRacc.toString(), 0)}%</b> of the {s.raccMl} mL reference amount (RACC).
            </p>
            <p className="mt-1">
              {s.kind === "single_serving" && <>This is a <b>single-serving container</b>. Serving size: <b>{facts!.servingSizeText}</b>.</>}
              {s.kind === "multi_serving" && <>Serving size: <b>{facts!.servingSizeText}</b>, <b>{facts!.servingsPerContainerText}</b> servings per container.</>}
              {s.kind === "dual_column_required" && <>Containers between 200% and 300% of the RACC need a <b>dual-column label</b>, which is not supported yet. Final export is blocked for this size.</>}
            </p>
            <p className="mt-1 text-xs text-muted">Rule: {s.rule}</p>
          </div>
        ) : (
          <p className="text-sm text-muted">Serving size appears here once ingredients and the batch yield are entered.</p>
        )}
      </div>
    </Card>
  );
}
