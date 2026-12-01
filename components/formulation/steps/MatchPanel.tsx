"use client";
import { useMemo, useState } from "react";
import { Check } from "lucide-react";
import { ADDED_SUGAR_OPTIONS, INGREDIENT_NUTRIENTS, blankProfile, resolveAddedSugars, type DraftLine, type IngredientProfile } from "@/lib/formulation/draft";
import { errorMessage, saveIngredient } from "@/lib/formulation/api";
import { NUTRIENTS } from "@/lib/nutrition/nutrients";
import { Badge, Button, Field, Input, Select, cx } from "@/components/shared/ui";
import { IngredientEditor } from "@/components/ingredients/IngredientEditor";
import { LabelingFields } from "@/components/ingredients/LabelingFields";
import { UsdaSearch } from "@/components/ingredients/UsdaSearch";
import { fmt } from "../format";

type SetProfile = (p: IngredientProfile | undefined) => void;

/** Share of the candidate's words that also appear in the line name. Only orders the suggestions. */
function similarity(a: string, b: string) {
  const ta = new Set(a.toLowerCase().split(/\W+/).filter(Boolean));
  const tb = b.toLowerCase().split(/\W+/).filter(Boolean);
  return tb.filter((t) => ta.has(t)).length / Math.max(ta.size, 1);
}

/** Attach nutrient data to a line: from the library, from USDA, or by entering it. */
export function MatchPanel({ line, library, libraryError, onLibraryChanged, onSet, onClose }: {
  line: DraftLine;
  /** Null while the library is loading. */
  library: IngredientProfile[] | null;
  libraryError: string;
  onLibraryChanged: () => void;
  onSet: SetProfile;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<"library" | "usda" | "custom">(line.profile ? "custom" : "library");
  const [saveError, setSaveError] = useState("");
  const ranked = useMemo(() => (library ?? []).map((p) => ({ p, score: similarity(line.name, p.name) })).sort((a, b) => b.score - a.score), [library, line.name]);
  const saveAndUse = async (np: IngredientProfile) => {
    try {
      onSet(await saveIngredient(np));
      onLibraryChanged();
      onClose();
    } catch (e) {
      setSaveError(errorMessage(e, "Could not save the ingredient."));
    }
  };
  const p = line.profile;
  const error = saveError || libraryError;

  if (p && p.source === "usda") {
    return <UsdaConfirm profile={p} onSave={saveAndUse} error={saveError} onSet={onSet} onClose={onClose} />;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {(["library", "usda", "custom"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx("rounded px-2 py-1", tab === t ? "bg-white font-medium shadow-sm" : "text-muted")}>
            {t === "library" ? "My ingredients" : t === "usda" ? "USDA" : p ? "Edit data" : "New ingredient"}
          </button>
        ))}
        <span className="flex-1" />
        {p && <Button variant="danger" onClick={() => onSet(undefined)}>Remove match</Button>}
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {tab === "library" && (
        library === null ? <p className="text-sm text-muted">Loading your ingredients…</p> : ranked.length === 0 ? <p className="text-sm text-muted">Your ingredient library is empty. Search USDA or add a new ingredient.</p> : (
          <ul className="divide-y divide-line rounded-md border border-line bg-white">
            {ranked.slice(0, 8).map(({ p: lp, score }) => (
              <li key={lp.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>{lp.name} <span className="text-xs text-muted">rev {lp.revision}{score > 0 ? " · name match" : ""}</span></span>
                <Button onClick={() => { onSet(structuredClone(lp)); onClose(); }}>Use</Button>
              </li>
            ))}
          </ul>
        )
      )}
      {tab === "usda" && <UsdaSearch initialQuery={line.name} onPick={(np) => onSet(np)} />}
      {tab === "custom" && (
        <IngredientEditor
          initial={p ?? blankProfile(line.name)}
          saveLabel={p ? "Save changes" : "Save and use"}
          onSave={(np) => void saveAndUse(np)}
          onCancel={onClose}
        />
      )}
    </div>
  );
}

/** A USDA suggestion must be confirmed by the user, with the density and sugar classification USDA does not supply. */
function UsdaConfirm({ profile, onSave, error, onSet, onClose }: { profile: IngredientProfile; onSave: (p: IngredientProfile) => Promise<void>; error: string; onSet: SetProfile; onClose: () => void }) {
  const [p, setP] = useState(profile);
  const basis = Object.values(p.nutrients)[0]?.per;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{p.usdaDescription}</div>
          <div className="text-xs text-muted">{p.sourceNote} · values per {String(basis?.value ?? 100)} {String(basis?.unit ?? "g")}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => onSet(undefined)}>Remove match</Button>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
      {p.warnings?.map((w, i) => <p key={i} className="text-xs text-warning">{w}</p>)}
      <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 sm:grid-cols-3">
        {INGREDIENT_NUTRIENTS.map((n) => {
          const v = n === "added_sugars" ? resolveAddedSugars(p) : p.nutrients[n];
          const unknown = !v || v.status === "unknown";
          return (
            <div key={n} className="flex justify-between border-b border-line py-0.5 text-xs">
              <span>{NUTRIENTS[n].name}</span>
              <span className={cx("tabular-nums", unknown && "text-warning")}>{unknown ? "unknown" : `${fmt(String(v.amount), 3)} ${NUTRIENTS[n].unit}`}</span>
            </div>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Display name"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="Density (g/mL)" hint="Required if this line is measured by volume. USDA does not provide density."><Input inputMode="decimal" value={p.densityGPerMl ?? ""} onChange={(e) => setP({ ...p, densityGPerMl: e.target.value })} /></Field>
        <Field label="Are its sugars added sugars?">
          <Select value={p.addedSugar} onChange={(e) => setP({ ...p, addedSugar: e.target.value as IngredientProfile["addedSugar"] })}>
            {ADDED_SUGAR_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
      </div>
      <details className="rounded-md border border-line bg-white p-3">
        <summary className="cursor-pointer text-sm font-medium">Labeling: ingredient statement and allergens</summary>
        <div className="mt-3"><LabelingFields p={p} onChange={setP} /></div>
      </details>
      <p className="text-xs text-muted">USDA values describe a generic food. Confirm this is a suitable match for the ingredient you actually use; supplier data is preferred when you have it.</p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => void onSave({ ...p, verification: "confirmed_usda" })}><Check className="h-4 w-4" />Confirm match</Button>
        {p.verification === "confirmed_usda" && <Badge tone="green">Confirmed</Badge>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  );
}
