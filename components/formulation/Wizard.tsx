"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, CircleAlert, CloudOff, Copy, Info, Loader2, Plus, Trash2 } from "lucide-react";
import {
  CATEGORY_OPTIONS, CONTAINER_PRESETS, CONTAINER_TYPES, DraftLine, FormulationDraft, IngredientProfile, UNIT_OPTIONS,
  computeDraft, lineMassG, newId, resolveAddedSugars,
} from "@/lib/formulation/draft";
import { ApiError, getDraft, listIngredients, saveDraft, saveIngredient, saveRevision } from "@/lib/formulation/api";
import { ImportLine, ImportPreview, sanitizeCsvCell } from "@/lib/imports/batchSheet";
import type { Finding } from "@/lib/calculations/engine";
import { NUTRIENTS, NutrientId } from "@/lib/nutrition/nutrients";
import { BeverageCategory } from "@/lib/regulatory/fda/serving";
import { FDA_MANDATORY_ORDER, NutritionFactsResult } from "@/lib/regulatory/fda/nutritionFacts";
import { Unit } from "@/lib/units";
import { dec } from "@/lib/decimal";
import { Badge, Button, Card, Field, Input, Select, cx } from "@/components/shared/ui";
import { ImportPanel } from "./ImportPanel";
import { IngredientEditor, blankProfile } from "@/components/ingredients/IngredientEditor";
import { UsdaSearch } from "@/components/ingredients/UsdaSearch";
import { LabelingFields } from "@/components/ingredients/LabelingFields";
import { LabelExport } from "./LabelExport";

const STEPS = ["Import", "Ingredients", "Packaging", "Review", "Export"] as const;

const fmt = (v: string | null | undefined, dp = 2) => {
  if (v === null || v === undefined || v === "") return "—";
  try {
    return dec(v).toDecimalPlaces(dp).toString();
  } catch {
    return v;
  }
};

type SaveState = "saved" | "saving" | "error" | "conflict";

/** Everything the server stores for the working copy; history and timestamps do not count as edits. */
const workingKey = (d: FormulationDraft) => {
  const { history: _h, updatedAt: _u, ...rest } = d; // eslint-disable-line @typescript-eslint/no-unused-vars
  return JSON.stringify(rest);
};

/**
 * Autosave with optimistic concurrency. Saves run one at a time; edits made while a save is in
 * flight are coalesced into the next save. A version conflict stops autosave until reload.
 */
function useAutosave(draft: FormulationDraft | null) {
  const version = useRef(0);
  const lastSaved = useRef("");
  const pending = useRef<FormulationDraft | null>(null);
  const inFlight = useRef<Promise<void> | null>(null);
  const stateRef = useRef<SaveState>("saved");
  const [state, setStateRaw] = useState<SaveState>("saved");
  const [message, setMessage] = useState("");
  const setState = (s: SaveState) => { stateRef.current = s; setStateRaw(s); };

  const loop = useCallback(async () => {
    while (pending.current) {
      const d = pending.current;
      pending.current = null;
      const key = workingKey(d);
      if (key === lastSaved.current) continue;
      setState("saving");
      try {
        const r = await saveDraft(d, version.current);
        version.current = r.version;
        lastSaved.current = key;
        setState("saved");
      } catch (e) {
        const conflict = e instanceof ApiError && e.status === 409;
        // Keep the unsaved edit for Retry (and the leave-page warning) unless it can never apply.
        pending.current = conflict ? null : d;
        setState(conflict ? "conflict" : "error");
        setMessage(e instanceof ApiError ? e.message : "Could not save.");
        return;
      }
    }
  }, []);

  const queue = useCallback((d: FormulationDraft) => {
    if (stateRef.current === "conflict") return;
    pending.current = d;
    if (!inFlight.current) {
      inFlight.current = loop().finally(() => { inFlight.current = null; });
    }
  }, [loop]);

  /** Saves immediately and waits. Resolves to true when the server has the latest working copy. */
  const flush = useCallback(async (d: FormulationDraft) => {
    queue(d);
    while (inFlight.current) await inFlight.current;
    return stateRef.current === "saved";
  }, [queue]);

  const init = useCallback((d: FormulationDraft, v: number) => {
    version.current = v;
    lastSaved.current = workingKey(d);
  }, []);

  useEffect(() => {
    if (!draft || !lastSaved.current) return;
    if (workingKey(draft) === lastSaved.current) return;
    const t = setTimeout(() => queue(draft), 600);
    return () => clearTimeout(t);
  }, [draft, queue]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (stateRef.current !== "saved" || pending.current) e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  const retry = () => draft && queue(draft);
  return { state, message, init, flush, retry };
}

function SaveStatus({ state, message, retry }: { state: SaveState; message: string; retry: () => void }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-1.5 text-xs">
      {state === "saving" && <><Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" aria-hidden />Saving…</>}
      {state === "saved" && <><Check className="h-3.5 w-3.5 text-emerald-700" aria-hidden />All changes saved</>}
      {state === "error" && <><CloudOff className="h-3.5 w-3.5 text-red-700" aria-hidden /><span className="text-red-700">Not saved. {message}</span><Button variant="ghost" onClick={retry}>Retry</Button></>}
      {state === "conflict" && <><CircleAlert className="h-3.5 w-3.5 text-red-700" aria-hidden /><span className="text-red-700">{message}</span><Button variant="ghost" onClick={() => window.location.reload()}>Reload</Button></>}
    </div>
  );
}

export function Wizard({ id }: { id: string }) {
  const [draft, setDraft] = useState<FormulationDraft | null>(null);
  const [step, setStep] = useState(0);
  const [loadError, setLoadError] = useState<"not_found" | string | null>(null);
  const save = useAutosave(draft);
  const { init } = save;

  useEffect(() => {
    let cancelled = false;
    getDraft(id)
      .then((found) => {
        if (cancelled) return;
        if (!found) return setLoadError("not_found");
        init(found.draft, found.version);
        setDraft(found.draft);
        if (found.draft.lines.length) setStep(1);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof ApiError ? e.message : "Could not load this formulation."));
    return () => { cancelled = true; };
  }, [id, init]);

  const comp = useMemo(() => (draft ? computeDraft(draft) : null), [draft]);

  if (loadError === "not_found") return <p className="text-sm text-slate-600">This formulation was not found in your workspace. <Link className="text-teal-700 underline" href="/formulations">Back to formulations</Link></p>;
  if (loadError) return <p role="alert" className="text-sm text-red-700">{loadError}</p>;
  if (!draft || !comp) return <p className="text-sm text-slate-500">Loading…</p>;

  const update = (patch: Partial<FormulationDraft>) => setDraft({ ...draft, ...patch });
  const blocking = comp.findings.filter((f) => f.severity === "blocking");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Formulation</p>
          <h1 className="text-lg font-semibold">{draft.productName || "Untitled beverage"}</h1>
          <SaveStatus state={save.state} message={save.message} retry={save.retry} />
        </div>
        <ol className="flex flex-wrap gap-1 text-sm">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button onClick={() => setStep(i)} className={cx("flex items-center gap-1.5 rounded-md px-2.5 py-1", step === i ? "bg-teal-700 text-white" : "text-slate-600 hover:bg-slate-100")}>
                <span className={cx("flex h-5 w-5 items-center justify-center rounded-full text-xs", step === i ? "bg-white/20" : "bg-slate-200")}>{i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-4">
          {step === 0 && <StepImport draft={draft} update={update} onDone={() => setStep(1)} />}
          {step === 1 && <StepIngredients draft={draft} update={update} comp={comp} />}
          {step === 2 && <StepPackaging draft={draft} update={update} facts={comp.facts} />}
          {step === 3 && <><StepReview facts={comp.facts} findings={comp.findings} />{comp.labelingFindings.length > 0 && <Card title="Ingredient statement and allergen issues"><FindingList findings={comp.labelingFindings} /></Card>}</>}
          {step === 4 && <><LabelExport draft={draft} update={update} comp={comp} /><StepExport draft={draft} setDraft={setDraft} flush={save.flush} facts={comp.facts} findings={comp.findings} /></>}
          <div className="flex justify-between">
            <Button disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            {step < STEPS.length - 1 && <Button variant="primary" onClick={() => setStep(step + 1)}>Continue to {STEPS[step + 1]}</Button>}
          </div>
        </div>
        <LivePanel draft={draft} facts={comp.facts} coverage={comp.coverage} blocking={blocking} />
      </div>
    </div>
  );
}

/* ---------- Step 1 ---------- */

function StepImport({ draft, update, onDone }: { draft: FormulationDraft; update: (p: Partial<FormulationDraft>) => void; onDone: () => void }) {
  const useLines = (lines: ImportLine[], meta: ImportPreview["metadata"], mode: "replace" | "append") => {
    const newLines: DraftLine[] = lines.map((l) => ({ lineId: newId(), name: l.name, quantity: l.quantity ?? "", unit: l.unit ?? "" }));
    update({
      lines: mode === "replace" ? newLines : [...draft.lines, ...newLines],
      productName: draft.productName || meta.productName || "",
      finishedYield: !draft.finishedYield.value && meta.batchYield
        ? { ...draft.finishedYield, kind: ["mg", "g", "kg", "oz", "lb"].includes(meta.batchYield.unit) ? "mass" : "volume", value: meta.batchYield.value, unit: meta.batchYield.unit }
        : draft.finishedYield,
    });
    onDone();
  };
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
          <Field label="Finished batch yield" hint="The verified finished amount, not the sum of the ingredients.">
            <div className="flex gap-2">
              <Input inputMode="decimal" value={draft.finishedYield.value} onChange={(e) => update({ finishedYield: { ...draft.finishedYield, value: e.target.value } })} />
              <Select className="w-28" value={draft.finishedYield.unit} onChange={(e) => {
                const unit = e.target.value as Unit;
                update({ finishedYield: { ...draft.finishedYield, unit, kind: ["mg", "g", "kg", "oz", "lb"].includes(unit) ? "mass" : "volume" } });
              }}>
                {UNIT_OPTIONS.filter((u) => u.value !== "mg").map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </Select>
            </div>
          </Field>
          <Field label={`Finished product density (g/mL)${isMass ? "" : ", optional"}`} hint={isMass ? "Needed to convert a mass yield to servings by volume." : "Lets the review show per-100 g values."}>
            <Input inputMode="decimal" value={draft.finishedYield.finishedDensityGPerMl} onChange={(e) => update({ finishedYield: { ...draft.finishedYield, finishedDensityGPerMl: e.target.value } })} />
          </Field>
          <Field label="Notes (optional)" className="sm:col-span-2 lg:col-span-3"><Input value={draft.notes} onChange={(e) => update({ notes: e.target.value })} /></Field>
        </div>
      </Card>
      <ImportPanel onUse={useLines} />
      <p className="text-sm text-slate-600">No batch sheet? <button className="text-teal-700 underline" onClick={() => { update({ lines: [...draft.lines, { lineId: newId(), name: "", quantity: "", unit: "kg" }] }); onDone(); }}>Enter ingredients manually</button>.</p>
    </>
  );
}

/* ---------- Step 2 ---------- */

function statusBadge(l: DraftLine) {
  const p = l.profile;
  if (!p) return <Badge tone="red">Missing data</Badge>;
  if (p.verification === "suggested_match") return <Badge tone="amber">Suggested match</Badge>;
  const unknown = FDA_MANDATORY_ORDER.filter((n) => n !== "energy").some((n) => {
    const v = n === "added_sugars" ? resolveAddedSugars(p) : p.nutrients[n];
    return !v || v.status === "unknown";
  });
  if (unknown) return <Badge tone="amber">Review required</Badge>;
  const label = { confirmed_usda: "Confirmed USDA match", user_provided: "User-provided data", verified_supplier: "Verified supplier data", lab_verified: "Lab-verified data", suggested_match: "" }[p.verification];
  return <Badge tone="green">{label}</Badge>;
}

function similarity(a: string, b: string) {
  const ta = new Set(a.toLowerCase().split(/\W+/).filter(Boolean));
  const tb = b.toLowerCase().split(/\W+/).filter(Boolean);
  return tb.filter((t) => ta.has(t)).length / Math.max(ta.size, 1);
}

function StepIngredients({ draft, update, comp }: { draft: FormulationDraft; update: (p: Partial<FormulationDraft>) => void; comp: ReturnType<typeof computeDraft> }) {
  const [open, setOpen] = useState<string | null>(null);
  const setLine = (lineId: string, patch: Partial<DraftLine>) => update({ lines: draft.lines.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)) });
  const removeLine = (lineId: string) => update({ lines: draft.lines.filter((l) => l.lineId !== lineId) });
  const dupLine = (l: DraftLine) => {
    const i = draft.lines.indexOf(l);
    const copy = { ...l, lineId: newId() };
    update({ lines: [...draft.lines.slice(0, i + 1), copy, ...draft.lines.slice(i + 1)] });
  };

  return (
    <Card title="Ingredients" actions={<Button onClick={() => update({ lines: [...draft.lines, { lineId: newId(), name: "", quantity: "", unit: "kg" }] })}><Plus className="h-4 w-4" />Add line</Button>}>
      {draft.lines.length === 0 ? (
        <p className="text-sm text-slate-500">No ingredients yet. Import a batch sheet or add a line.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                <th className="py-1 font-medium">Ingredient</th>
                <th className="py-1 font-medium">Quantity</th>
                <th className="py-1 font-medium">Unit</th>
                <th className="py-1 text-right font-medium">Weight</th>
                <th className="py-1 text-right font-medium">Formula %</th>
                <th className="py-1 pl-3 font-medium">Data source</th>
                <th className="py-1 font-medium">Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l) => {
                const mass = lineMassG(l);
                return (
                  <FragmentRow key={l.lineId}>
                    <tr className="border-t border-slate-100 align-middle">
                      <td className="py-1 pr-2"><Input aria-label="Ingredient name" value={l.name} onChange={(e) => setLine(l.lineId, { name: e.target.value })} /></td>
                      <td className="py-1 pr-2"><Input aria-label="Quantity" inputMode="decimal" className="w-24" value={l.quantity} onChange={(e) => setLine(l.lineId, { quantity: e.target.value })} /></td>
                      <td className="py-1 pr-2">
                        <Select aria-label="Unit" className="w-28" value={l.unit} onChange={(e) => setLine(l.lineId, { unit: e.target.value as Unit })}>
                          <option value="">Choose…</option>
                          {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                        </Select>
                      </td>
                      <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums">{mass ? `${fmt(dec(mass).div(1000).toString(), 3)} kg` : <span className="text-xs text-amber-700">needs density</span>}</td>
                      <td className="py-1 pr-2 text-right tabular-nums">{fmt(comp.formulaPercent[l.lineId], 3)}</td>
                      <td className="max-w-48 truncate py-1 pl-3 pr-2 text-xs text-slate-600">{l.profile ? l.profile.name : "—"}</td>
                      <td className="py-1 pr-2">{statusBadge(l)}</td>
                      <td className="whitespace-nowrap py-1 text-right">
                        <Button variant="ghost" onClick={() => setOpen(open === l.lineId ? null : l.lineId)}>{l.profile ? "Data" : "Match"}</Button>
                        <Button variant="ghost" aria-label="Duplicate line" onClick={() => dupLine(l)}><Copy className="h-4 w-4" /></Button>
                        <Button variant="danger" aria-label="Delete line" onClick={() => removeLine(l.lineId)}><Trash2 className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                    {open === l.lineId && (
                      <tr>
                        <td colSpan={8} className="bg-slate-50 p-3">
                          <MatchPanel line={l} onSet={(profile) => { setLine(l.lineId, { profile }); }} onClose={() => setOpen(null)} />
                        </td>
                      </tr>
                    )}
                  </FragmentRow>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <FindingList findings={comp.findings.filter((f) => f.lineId)} lines={draft.lines} />
    </Card>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function MatchPanel({ line, onSet, onClose }: { line: DraftLine; onSet: (p: IngredientProfile | undefined) => void; onClose: () => void }) {
  const [tab, setTab] = useState<"library" | "usda" | "custom">(line.profile ? "custom" : "library");
  const [items, setItems] = useState<IngredientProfile[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    listIngredients().then(setItems).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load your ingredients."));
  }, []);
  const library = useMemo(() => (items ?? []).map((p) => ({ p, score: similarity(line.name, p.name) })).sort((a, b) => b.score - a.score), [items, line.name]);
  const saveAndUse = async (np: IngredientProfile) => {
    try {
      onSet(await saveIngredient(np));
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save the ingredient.");
    }
  };
  const p = line.profile;

  if (p && p.source === "usda") {
    return <UsdaConfirm profile={p} onSet={onSet} onClose={onClose} />;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1 text-xs">
        {(["library", "usda", "custom"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cx("rounded px-2 py-1", tab === t ? "bg-white font-medium shadow-sm" : "text-slate-600")}>
            {t === "library" ? "My ingredients" : t === "usda" ? "USDA" : p ? "Edit data" : "New ingredient"}
          </button>
        ))}
        <span className="flex-1" />
        {p && <Button variant="danger" onClick={() => onSet(undefined)}>Remove match</Button>}
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {tab === "library" && (
        items === null ? <p className="text-sm text-slate-500">Loading your ingredients…</p> : library.length === 0 ? <p className="text-sm text-slate-500">Your ingredient library is empty. Search USDA or add a new ingredient.</p> : (
          <ul className="divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
            {library.slice(0, 8).map(({ p: lp, score }) => (
              <li key={lp.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>{lp.name} <span className="text-xs text-slate-500">rev {lp.revision}{score > 0 ? " · name match" : ""}</span></span>
                <Button onClick={() => { onSet(JSON.parse(JSON.stringify(lp))); onClose(); }}>Use</Button>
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

function UsdaConfirm({ profile, onSet, onClose }: { profile: IngredientProfile; onSet: (p: IngredientProfile | undefined) => void; onClose: () => void }) {
  const [p, setP] = useState(profile);
  const [error, setError] = useState("");
  const confirm = async () => {
    try {
      onSet(await saveIngredient({ ...p, verification: "confirmed_usda" }));
      onClose();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not save the ingredient.");
    }
  };
  const known = FDA_MANDATORY_ORDER.filter((n) => n !== "energy");
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-medium">{p.usdaDescription}</div>
          <div className="text-xs text-slate-500">{p.sourceNote} · values per {String(Object.values(p.nutrients)[0]?.per.value ?? 100)} {String(Object.values(p.nutrients)[0]?.per.unit ?? "g")}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => onSet(undefined)}>Remove match</Button>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
      {p.warnings?.map((w, i) => <p key={i} className="text-xs text-amber-800">{w}</p>)}
      <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 sm:grid-cols-3">
        {known.map((n) => {
          const v = n === "added_sugars" ? resolveAddedSugars(p) : p.nutrients[n];
          return (
            <div key={n} className="flex justify-between border-b border-slate-200 py-0.5 text-xs">
              <span>{NUTRIENTS[n].name}</span>
              <span className={cx("tabular-nums", (!v || v.status === "unknown") && "text-amber-700")}>{!v || v.status === "unknown" ? "unknown" : `${fmt(String(v.amount), 3)} ${NUTRIENTS[n].unit}`}</span>
            </div>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Display name"><Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} /></Field>
        <Field label="Density (g/mL)" hint="Required if this line is measured by volume. USDA does not provide density."><Input inputMode="decimal" value={p.densityGPerMl ?? ""} onChange={(e) => setP({ ...p, densityGPerMl: e.target.value })} /></Field>
        <Field label="Are its sugars added sugars?">
          <Select value={p.addedSugar} onChange={(e) => setP({ ...p, addedSugar: e.target.value as IngredientProfile["addedSugar"] })}>
            <option value="unknown">Not classified yet</option>
            <option value="added">Yes, added sugars</option>
            <option value="not_added">No, not added sugars</option>
          </Select>
        </Field>
      </div>
      <details className="rounded-md border border-slate-200 bg-white p-3">
        <summary className="cursor-pointer text-sm font-medium">Labeling: ingredient statement and allergens</summary>
        <div className="mt-3"><LabelingFields p={p} onChange={setP} /></div>
      </details>
      <p className="text-xs text-slate-500">USDA values describe a generic food. Confirm this is a suitable match for the ingredient you actually use; supplier data is preferred when you have it.</p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => void confirm()}><Check className="h-4 w-4" />Confirm match</Button>
        {p.verification === "confirmed_usda" && <Badge tone="green">Confirmed</Badge>}
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </div>
  );
}

/* ---------- Step 3 ---------- */

function StepPackaging({ draft, update, facts }: { draft: FormulationDraft; update: (p: Partial<FormulationDraft>) => void; facts: NutritionFactsResult | null }) {
  const c = draft.container;
  const s = facts?.serving;
  return (
    <Card title="Packaging">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Container type">
            <Select value={c.type} onChange={(e) => { const t = CONTAINER_TYPES.find((x) => x.value === e.target.value)!; update({ container: { ...c, type: t.value, word: t.word } }); }}>
              {CONTAINER_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Exact fill volume" hint="Use the manufacturer-specified fill.">
            <div className="flex gap-2">
              <Input inputMode="decimal" value={c.value} onChange={(e) => update({ container: { ...c, value: e.target.value } })} />
              <Select className="w-28" value={c.unit} onChange={(e) => update({ container: { ...c, unit: e.target.value as Unit } })}>
                {UNIT_OPTIONS.filter((u) => ["mL", "L", "fl_oz_us"].includes(u.value)).map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
              </Select>
            </div>
          </Field>
          <Field label="Word used on label" hint={`Serving size reads "1 ${c.word || "container"}" for single-serving packages.`}>
            <Input value={c.word} onChange={(e) => update({ container: { ...c, word: e.target.value } })} />
          </Field>
        </div>
        <div className="flex flex-wrap gap-1">
          {CONTAINER_PRESETS.map((p) => (
            <button key={p.label} onClick={() => update({ container: { ...c, value: p.value, unit: p.unit } })} className={cx("rounded-md border px-2 py-1 text-xs", c.value === p.value && c.unit === p.unit ? "border-teal-700 bg-teal-50 text-teal-900" : "border-slate-200 text-slate-700 hover:bg-slate-50")}>
              {p.label}
            </button>
          ))}
        </div>
        {s ? (
          <div className="rounded-md bg-slate-50 p-3 text-sm">
            <p>
              Container holds <b>{fmt(s.containerMl.toString(), 1)} mL</b>, which is <b>{fmt(s.percentOfRacc.toString(), 0)}%</b> of the {s.raccMl} mL reference amount (RACC).
            </p>
            <p className="mt-1">
              {s.kind === "single_serving" && <>This is a <b>single-serving container</b>. Serving size: <b>{facts!.servingSizeText}</b>.</>}
              {s.kind === "multi_serving" && <>Serving size: <b>{facts!.servingSizeText}</b>, <b>{facts!.servingsPerContainerText}</b> servings per container.</>}
              {s.kind === "dual_column_required" && <>Containers between 200% and 300% of the RACC need a <b>dual-column label</b>, which is not supported yet. Final export is blocked for this size.</>}
            </p>
            <p className="mt-1 text-xs text-slate-500">Rule: {s.rule}</p>
          </div>
        ) : (
          <p className="text-sm text-slate-500">Serving size appears here once ingredients and the batch yield are entered.</p>
        )}
      </div>
    </Card>
  );
}

/* ---------- Step 4 ---------- */

function StepReview({ facts, findings }: { facts: NutritionFactsResult | null; findings: Finding[] }) {
  if (!facts) return <Card title="Review"><p className="text-sm text-slate-500">Add ingredients, a batch yield and a container size to see results.</p><FindingList findings={findings} /></Card>;
  return (
    <>
      <Card title="Nutrition results" actions={<span className="text-xs text-slate-500">Ruleset {facts.rulesetVersion}</span>}>
        <p className="mb-3 text-sm text-slate-600">Serving size <b>{facts.servingSizeText}</b> · Servings per container <b>{facts.servingsPerContainerText}</b> · Calories method: general 4/4/9 factors</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="text-right text-xs text-slate-500">
                <th className="py-1 text-left font-medium">Nutrient</th>
                <th className="py-1 font-medium">Unrounded / serving</th>
                <th className="py-1 font-medium">Declared</th>
                <th className="py-1 font-medium">% DV</th>
                <th className="py-1 font-medium">Per container</th>
                <th className="py-1 font-medium">Per 100 mL</th>
                <th className="py-1 pl-3 text-left font-medium">Rule</th>
              </tr>
            </thead>
            <tbody>
              {facts.rows.map((r) => (
                <tr key={r.nutrientId} className="border-t border-slate-100 text-right tabular-nums">
                  <td className="py-1 text-left">{r.name}</td>
                  <td className="py-1">{r.unroundedPerServing ? `${fmt(r.unroundedPerServing.toString(), 4)} ${r.unit}` : <span className="text-amber-700">unknown</span>}</td>
                  <td className="py-1 font-medium">{r.declared ? `${r.declared.display}${r.declared.value !== null || r.declared.display.startsWith("less") ? (r.unit === "kcal" ? "" : ` ${r.unit}`) : ""}` : "—"}</td>
                  <td className="py-1">{r.percentDv ? `${r.percentDv.declared.toString()}%` : ""}</td>
                  <td className="py-1">{r.perContainerUnrounded ? fmt(r.perContainerUnrounded.toString(), 3) : "—"}</td>
                  <td className="py-1">{r.per100mlUnrounded ? fmt(r.per100mlUnrounded.toString(), 3) : "—"}</td>
                  <td className="py-1 pl-3 text-left text-xs text-slate-500">{r.declared ? `21 CFR 101.9${r.declared.paragraph}` : ""}{r.declared?.reviewStatus === "needs_verification" && <Badge tone="amber">verify</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Issues"><FindingList findings={findings} /></Card>
    </>
  );
}

function FindingList({ findings, lines }: { findings: Finding[]; lines?: DraftLine[] }) {
  if (!findings.length) return null;
  const order = { blocking: 0, warning: 1, info: 2 };
  return (
    <ul className="mt-3 space-y-1.5">
      {[...findings].sort((a, b) => order[a.severity] - order[b.severity]).map((f, i) => (
        <li key={i} className="flex items-start gap-2 text-sm">
          {f.severity === "blocking" ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" /> : f.severity === "warning" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />}
          <span>{f.message}{f.nutrientId && f.code === "NUTRIENT_DATA_MISSING" && lines ? ` (${lines.filter((l) => !l.profile).length} unmatched line(s))` : ""}</span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Step 5 ---------- */

function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

function StepExport({ draft, setDraft, flush, facts, findings }: { draft: FormulationDraft; setDraft: (d: FormulationDraft) => void; flush: (d: FormulationDraft) => Promise<boolean>; facts: NutritionFactsResult | null; findings: Finding[] }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [revError, setRevError] = useState("");
  const saveRev = async () => {
    setBusy(true);
    setRevError("");
    try {
      if (!(await flush(draft))) throw new Error("Save the formulation before recording a revision.");
      const rev = await saveRevision(draft.id, note || "Saved revision");
      setDraft({ ...draft, history: [...draft.history, rev] });
      setNote("");
    } catch (e) {
      setRevError(e instanceof Error ? e.message : "Could not save the revision.");
    } finally {
      setBusy(false);
    }
  };
  const isDraft = !facts || !facts.finalExportAllowed || Boolean(draft.isSample);
  const base = (draft.productName || "formulation").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");

  const exportJson = () => {
    const comp = computeDraft(draft);
    download(`${base}${isDraft ? "_DRAFT" : ""}_calculation.json`, "application/json", JSON.stringify({
      status: isDraft ? "DRAFT - unresolved issues" : "Passed all implemented checks",
      scope: facts?.scopeStatement,
      generatedAt: new Date().toISOString(),
      product: { name: draft.productName, brand: draft.brand, sku: draft.sku, category: draft.category },
      revision: draft.history.at(-1)?.revision ?? null,
      inputs: comp.input,
      results: facts,
      findings,
    }, null, 2));
  };

  const exportCsv = () => {
    const rows = [["Nutrient", "Unit", "Unrounded per serving", "Declared", "%DV", "Rule", "Citation"]];
    for (const r of facts?.rows ?? []) {
      rows.push([r.name, r.unit, r.unroundedPerServing?.toString() ?? "unknown", r.declared?.display ?? "", r.percentDv?.declared.toString() ?? "", r.declared?.ruleId ?? "", r.declared ? `21 CFR 101.9${r.declared.paragraph}` : ""]);
    }
    const header = [`# ${draft.productName || "Untitled"}${isDraft ? " (DRAFT - unresolved issues)" : ""}`, `# Serving size: ${facts?.servingSizeText ?? "n/a"}`];
    download(`${base}${isDraft ? "_DRAFT" : ""}_nutrition.csv`, "text/csv", [...header, ...rows.map((r) => r.map((c) => sanitizeCsvCell(String(c))).join(","))].join("\n"));
  };

  return (
    <>
      <Card title="Data exports">
        <div className="space-y-3 text-sm">
          {isDraft ? (
            <p className="flex items-start gap-2 rounded-md bg-amber-50 p-3 text-amber-900"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Unresolved issues remain, so exports are marked DRAFT. Resolve the items in Review to export final values.</p>
          ) : (
            <p className="rounded-md bg-emerald-50 p-3 text-emerald-900">{facts!.scopeStatement}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button onClick={exportJson}>Download calculation (JSON)</Button>
            <Button onClick={exportCsv} disabled={!facts}>Download nutrition summary (CSV)</Button>
          </div>
        </div>
      </Card>
      <Card title="Revision history">
        <div className="space-y-3">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Note for this revision" className="min-w-0 flex-1"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Updated sugar level per R&D" /></Field>
            <Button variant="primary" disabled={busy} onClick={() => void saveRev()}>{busy ? "Saving…" : "Save revision"}</Button>
          </div>
          {revError && <p role="alert" className="text-sm text-red-700">{revError}</p>}
          {draft.history.length === 0 ? <p className="text-sm text-slate-500">No saved revisions yet.</p> : (
            <ul className="divide-y divide-slate-100 text-sm">
              {[...draft.history].reverse().map((h) => (
                <li key={h.revision} className="flex items-center justify-between gap-2 py-1.5">
                  <span><b>Rev {h.revision}</b> · {new Date(h.savedAt).toLocaleString()} · {h.note}</span>
                  <Button variant="ghost" onClick={() => setDraft({ ...JSON.parse(JSON.stringify(h.snapshot)), id: draft.id, history: draft.history, updatedAt: new Date().toISOString() })}>Restore</Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-slate-500">Each revision is a permanent snapshot stored with your workspace, along with the calculation engine and rule set versions. Restoring copies it into the working draft; nothing is overwritten.</p>
        </div>
      </Card>
    </>
  );
}

/* ---------- Side panel ---------- */

function LivePanel({ draft, facts, coverage, blocking }: { draft: FormulationDraft; facts: NutritionFactsResult | null; coverage: { complete: number; total: number }; blocking: Finding[] }) {
  const row = (n: NutrientId) => facts?.rows.find((r) => r.nutrientId === n);
  const cal = row("energy");
  const added = row("added_sugars");
  return (
    <aside className="space-y-3 lg:sticky lg:top-4 lg:self-start">
      <Card title="Live summary">
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between"><dt className="text-slate-600">Batch yield</dt><dd>{draft.finishedYield.value ? `${draft.finishedYield.value} ${UNIT_OPTIONS.find((u) => u.value === draft.finishedYield.unit)?.label}` : "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-600">Container</dt><dd>{draft.container.value} {UNIT_OPTIONS.find((u) => u.value === draft.container.unit)?.label}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-600">Calories / serving</dt><dd className="font-medium">{cal?.declared?.display ?? "—"}</dd></div>
          <div className="flex justify-between"><dt className="text-slate-600">Added sugars / container</dt><dd>{added?.perContainerUnrounded ? `${fmt(added.perContainerUnrounded.toString(), 2)} g` : "—"}</dd></div>
          <div>
            <div className="flex justify-between"><dt className="text-slate-600">Ingredient data coverage</dt><dd>{coverage.complete}/{coverage.total}</dd></div>
            <div className="mt-1 h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-teal-600" style={{ width: `${coverage.total ? (coverage.complete / coverage.total) * 100 : 0}%` }} /></div>
          </div>
        </dl>
      </Card>
      {blocking.length > 0 ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900">
          <p className="font-medium">Final export unavailable</p>
          <p className="mt-1 text-xs">{blocking[0].message}{blocking.length > 1 ? ` (+${blocking.length - 1} more)` : ""}</p>
        </div>
      ) : facts ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">No blocking issues. Check warnings in Review.</div>
      ) : null}
    </aside>
  );
}
