"use client";
import { Art } from "@/components/brand/Art";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Check, CircleAlert, CloudOff, Copy, Download, Info, Loader2, Plus, Trash2 } from "lucide-react";
import {
  CATEGORY_OPTIONS, CONTAINER_PRESETS, JURISDICTION_OPTIONS, CONTAINER_TYPES, DraftLine, FormulationDraft, IngredientProfile, UNIT_OPTIONS,
  DraftComputation, computeDraft, lineMassG, newId, resolveAddedSugars,
} from "@/lib/formulation/draft";
import { ApiError, getDraft, listIngredients, saveDraft, saveIngredient, saveRevision } from "@/lib/formulation/api";
import { ImportLine, ImportPreview, sanitizeCsvCell } from "@/lib/imports/batchSheet";
import type { Finding } from "@/lib/calculations/engine";
import { NUTRIENTS, NutrientId } from "@/lib/nutrition/nutrients";
import { BeverageCategory } from "@/lib/regulatory/fda/serving";
import { FDA_MANDATORY_ORDER, NutritionFactsResult } from "@/lib/regulatory/fda/nutritionFacts";
import { Unit } from "@/lib/units";
import { dec } from "@/lib/decimal";
import { Alert, Badge, Button, Card, EmptyState, Field, Input, Loading, Progress, Select, cx } from "@/components/shared/ui";
import { renderNutritionFactsSvg } from "@/lib/exports/nutritionFactsSvg";
import { ImportPanel } from "./ImportPanel";
import { IngredientEditor, blankProfile } from "@/components/ingredients/IngredientEditor";
import { UsdaSearch } from "@/components/ingredients/UsdaSearch";
import { LabelingFields } from "@/components/ingredients/LabelingFields";
import { LabelExport, exportStatus } from "./LabelExport";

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
      {state === "saved" && <><Check className="h-3.5 w-3.5 text-success" aria-hidden />All changes saved</>}
      {state === "error" && <><CloudOff className="h-3.5 w-3.5 text-danger" aria-hidden /><span className="text-danger">Not saved. {message}</span><Button variant="ghost" onClick={retry}>Retry</Button></>}
      {state === "conflict" && <><CircleAlert className="h-3.5 w-3.5 text-danger" aria-hidden /><span className="text-danger">{message}</span><Button variant="ghost" onClick={() => window.location.reload()}>Reload</Button></>}
    </div>
  );
}

const STEP_PARAM: Record<string, number> = { import: 0, ingredients: 1, packaging: 2, review: 3, export: 4 };

export function Wizard({ id, initialStep }: { id: string; initialStep?: string }) {
  const [draft, setDraft] = useState<FormulationDraft | null>(null);
  const [step, setStepRaw] = useState(initialStep && initialStep in STEP_PARAM ? STEP_PARAM[initialStep] : 0);
  const [view, setView] = useState<"editor" | "preview">("editor");
  const [loadError, setLoadError] = useState<"not_found" | string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const save = useAutosave(draft);
  const { init } = save;

  /** Changing stage moves focus to the stage heading so keyboard and screen reader users follow along. */
  const setStep = (i: number) => {
    setStepRaw(i);
    setView("editor");
    requestAnimationFrame(() => headingRef.current?.focus());
  };

  useEffect(() => {
    let cancelled = false;
    getDraft(id)
      .then((found) => {
        if (cancelled) return;
        if (!found) return setLoadError("not_found");
        init(found.draft, found.version);
        setDraft(found.draft);
        if (found.draft.lines.length && !(initialStep && initialStep in STEP_PARAM)) setStepRaw(1);
      })
      .catch((e) => !cancelled && setLoadError(e instanceof ApiError ? e.message : "Could not load this formulation."));
    return () => { cancelled = true; };
  }, [id, init, initialStep]);

  const comp = useMemo(() => (draft ? computeDraft(draft) : null), [draft]);

  if (loadError === "not_found") return <EmptyState title="Project not found">This formulation was not found in your workspace. <Link className="text-primary underline" href="/formulations">Back to projects</Link></EmptyState>;
  if (loadError) return <Alert tone="danger" live title="Could not open this project">{loadError}</Alert>;
  if (!draft || !comp) return <Loading label="Loading project…" lines={6} />;

  const update = (patch: Partial<FormulationDraft>) => setDraft({ ...draft, ...patch });
  const blocking = comp.findings.filter((f) => f.severity === "blocking");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary">{draft.isSample ? "Sample project · fictional data" : "Project"}</p>
          <h1 className="font-display break-words text-3xl leading-tight">{draft.productName || "Untitled beverage"}</h1>
          <div className="no-print"><SaveStatus state={save.state} message={save.message} retry={save.retry} /></div>
        </div>
        <Button variant="primary" onClick={() => setStep(4)} className="no-print"><Download className="h-4 w-4" aria-hidden />Export</Button>
      </div>

      <nav aria-label="Workflow stages" className="no-print relative -mx-1 overflow-x-auto px-1">
        <ol className="flex min-w-max gap-1 rounded-[var(--radius-panel)] border border-line bg-surface p-1 text-sm">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => setStep(i)}
                aria-current={step === i ? "step" : undefined}
                className={cx("flex min-h-9 items-center gap-2 rounded-[var(--radius-control)] px-3 font-medium pointer-coarse:min-h-11", step === i ? "bg-primary text-white" : "text-ink hover:bg-canvas-deep")}
              >
                <span className={cx("flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold", step === i ? "bg-lemon text-ink" : "bg-canvas-deep text-ink")}>{i + 1}</span>
                {s}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <div role="group" aria-label="Show editor or label preview" className="no-print sticky top-16 z-20 -mx-4 flex gap-1 border-b border-line bg-canvas/95 px-4 py-2 backdrop-blur-sm xl:hidden">
        {(["editor", "preview"] as const).map((v) => (
          <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)} className={cx("min-h-11 flex-1 rounded-[var(--radius-control)] text-sm font-semibold", view === v ? "bg-primary text-white" : "bg-surface text-ink ring-1 ring-line-strong")}>
            {v === "editor" ? "Editor" : "Label preview"}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className={cx("min-w-0 space-y-4", view === "preview" && "hidden xl:block")}>
          <h2 ref={headingRef} tabIndex={-1} className="sr-only">Stage {step + 1} of {STEPS.length}: {STEPS[step]}</h2>
          {step === 0 && <StepImport draft={draft} update={update} onDone={() => setStep(1)} />}
          {step === 1 && <StepIngredients draft={draft} update={update} comp={comp} />}
          {step === 2 && <StepPackaging draft={draft} update={update} facts={comp.facts} />}
          {step === 3 && <><StepReview facts={comp.facts} findings={comp.findings} />{comp.labelingFindings.length > 0 && <Card title="Ingredient statement and allergen issues"><FindingList findings={comp.labelingFindings} /></Card>}</>}
          {step === 4 && <><LabelExport draft={draft} update={update} comp={comp} /><StepExport draft={draft} setDraft={setDraft} flush={save.flush} facts={comp.facts} findings={comp.findings} /></>}
          <div className="no-print flex justify-between gap-2">
            <Button disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            {step < STEPS.length - 1 && <Button variant="primary" onClick={() => setStep(step + 1)}>Continue to {STEPS[step + 1]}</Button>}
          </div>
        </div>
        <div className={cx("min-w-0", view === "editor" && "hidden xl:block")}>
          <LivePanel draft={draft} comp={comp} blocking={blocking} onReview={() => setStep(3)} />
        </div>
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
          <Field label="Jurisdiction" hint="Other rule sets are not available yet.">
            <Select value="us_fda" onChange={() => undefined}>
              {JURISDICTION_OPTIONS.map((j) => <option key={j.value} value={j.value} disabled={j.disabled}>{j.label}</option>)}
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
      <p className="text-sm text-muted">No batch sheet? <button type="button" className="font-semibold text-primary underline" onClick={() => { update({ lines: [...draft.lines, { lineId: newId(), name: "", quantity: "", unit: "kg" }] }); onDone(); }}>Enter ingredients manually</button>.</p>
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
        <p className="text-sm text-muted">No ingredients yet. Import a batch sheet or add a line.</p>
      ) : (
        <div tabIndex={0} role="region" aria-label="Ingredient table (scrolls sideways)" className="relative overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
            <caption className="sr-only">Ingredient lines with quantity, weight, formula percentage and data source</caption>
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="py-1 font-semibold">Ingredient</th>
                <th scope="col" className="py-1 font-semibold">Quantity</th>
                <th scope="col" className="py-1 font-semibold">Unit</th>
                <th scope="col" className="whitespace-nowrap py-1 text-right font-semibold">Weight · %</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l) => {
                const mass = lineMassG(l);
                return (
                  <FragmentRow key={l.lineId}>
                    <tr className="border-t border-line align-middle">
                      <td className="py-2 pr-2 align-top">
                        <Input aria-label="Ingredient name" title={l.name} className="w-full min-w-44" value={l.name} onChange={(e) => setLine(l.lineId, { name: e.target.value })} />
                        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                          {statusBadge(l)}
                          {l.profile && <span className="max-w-56 truncate text-xs text-muted" title={l.profile.name}>{l.profile.name}</span>}
                        </div>
                      </td>
                      <td className="py-2 pr-2 align-top"><Input aria-label="Quantity" inputMode="decimal" className="w-20 text-right tabular-nums" value={l.quantity} onChange={(e) => setLine(l.lineId, { quantity: e.target.value })} /></td>
                      <td className="py-2 pr-2 align-top">
                        <Select aria-label="Unit" className="w-28" value={l.unit} onChange={(e) => setLine(l.lineId, { unit: e.target.value as Unit })}>
                          <option value="">Choose…</option>
                          {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                        </Select>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-2 text-right align-top tabular-nums">
                        <div>{mass ? `${fmt(dec(mass).div(1000).toString(), 3)} kg` : <span className="text-xs text-warning">needs density</span>}</div>
                        <div className="text-xs text-muted">{comp.formulaPercent[l.lineId] ? `${fmt(comp.formulaPercent[l.lineId], 3)}%` : "—"}</div>
                      </td>
                      <td className="whitespace-nowrap py-2 text-right align-top">
                        <Button variant="ghost" size="sm" onClick={() => setOpen(open === l.lineId ? null : l.lineId)}>{l.profile ? "Data" : "Match"}</Button>
                        <Button variant="ghost" size="sm" aria-label={`Duplicate ${l.name || "line"}`} onClick={() => dupLine(l)}><Copy className="h-4 w-4" /></Button>
                        <Button variant="danger" size="sm" aria-label={`Delete ${l.name || "line"}`} onClick={() => removeLine(l.lineId)}><Trash2 className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                    {open === l.lineId && (
                      <tr>
                        <td colSpan={5} className="bg-canvas p-3">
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
        items === null ? <p className="text-sm text-muted">Loading your ingredients…</p> : library.length === 0 ? <p className="text-sm text-muted">Your ingredient library is empty. Search USDA or add a new ingredient.</p> : (
          <ul className="divide-y divide-line rounded-md border border-line bg-white">
            {library.slice(0, 8).map(({ p: lp, score }) => (
              <li key={lp.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span>{lp.name} <span className="text-xs text-muted">rev {lp.revision}{score > 0 ? " · name match" : ""}</span></span>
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
          <div className="text-xs text-muted">{p.sourceNote} · values per {String(Object.values(p.nutrients)[0]?.per.value ?? 100)} {String(Object.values(p.nutrients)[0]?.per.unit ?? "g")}</div>
        </div>
        <div className="flex gap-2">
          <Button variant="danger" onClick={() => onSet(undefined)}>Remove match</Button>
          <Button variant="ghost" onClick={onClose}>Close</Button>
        </div>
      </div>
      {p.warnings?.map((w, i) => <p key={i} className="text-xs text-warning">{w}</p>)}
      <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 sm:grid-cols-3">
        {known.map((n) => {
          const v = n === "added_sugars" ? resolveAddedSugars(p) : p.nutrients[n];
          return (
            <div key={n} className="flex justify-between border-b border-line py-0.5 text-xs">
              <span>{NUTRIENTS[n].name}</span>
              <span className={cx("tabular-nums", (!v || v.status === "unknown") && "text-warning")}>{!v || v.status === "unknown" ? "unknown" : `${fmt(String(v.amount), 3)} ${NUTRIENTS[n].unit}`}</span>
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
      <details className="rounded-md border border-line bg-white p-3">
        <summary className="cursor-pointer text-sm font-medium">Labeling: ingredient statement and allergens</summary>
        <div className="mt-3"><LabelingFields p={p} onChange={setP} /></div>
      </details>
      <p className="text-xs text-muted">USDA values describe a generic food. Confirm this is a suitable match for the ingredient you actually use; supplier data is preferred when you have it.</p>
      <div className="flex gap-2">
        <Button variant="primary" onClick={() => void confirm()}><Check className="h-4 w-4" />Confirm match</Button>
        {p.verification === "confirmed_usda" && <Badge tone="green">Confirmed</Badge>}
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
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
            <button key={p.label} onClick={() => update({ container: { ...c, value: p.value, unit: p.unit } })} className={cx("rounded-md border px-2 py-1 text-xs", c.value === p.value && c.unit === p.unit ? "border-primary bg-primary-soft text-primary" : "border-line text-muted hover:bg-canvas")}>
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

/* ---------- Step 4 ---------- */

function StepReview({ facts, findings }: { facts: NutritionFactsResult | null; findings: Finding[] }) {
  if (!facts) return <Card title="Review"><p className="text-sm text-muted">Add ingredients, a batch yield and a container size to see results.</p><FindingList findings={findings} /></Card>;
  return (
    <>
      <Card title="Nutrition results" actions={<span className="text-xs text-muted">Ruleset {facts.rulesetVersion}</span>}>
        <p className="mb-3 text-sm text-muted">Serving size <b>{facts.servingSizeText}</b> · Servings per container <b>{facts.servingsPerContainerText}</b> · Calories method: general 4/4/9 factors</p>
        <div tabIndex={0} role="region" aria-label="Nutrition values table (scrolls sideways)" className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-right align-bottom text-xs text-muted [&>th]:px-2 [&>th:first-child]:pl-0">
                <th scope="col" className="py-1 text-left font-medium">Nutrient</th>
                <th scope="col" className="py-1 font-medium">Unrounded / serving</th>
                <th scope="col" className="py-1 font-medium">Declared</th>
                <th scope="col" className="py-1 font-medium">% DV</th>
                <th scope="col" className="py-1 font-medium">Per container</th>
                <th scope="col" className="py-1 font-medium">Per 100 mL</th>
                <th scope="col" className="py-1 pl-3 text-left font-medium">Rule</th>
              </tr>
            </thead>
            <tbody>
              {facts.rows.map((r) => (
                <tr key={r.nutrientId} className="border-t border-line text-right tabular-nums [&>td]:px-2 [&>td:first-child]:pl-0">
                  <td className="py-1 text-left">{r.name}</td>
                  <td className="whitespace-nowrap py-1">{r.unroundedPerServing ? `${fmt(r.unroundedPerServing.toString(), 4)} ${r.unit}` : <span className="text-warning">unknown</span>}</td>
                  <td className="whitespace-nowrap py-1 font-medium">{r.declared ? `${r.declared.display}${r.declared.value !== null || r.declared.display.startsWith("less") ? (r.unit === "kcal" ? "" : ` ${r.unit}`) : ""}` : "—"}</td>
                  <td className="py-1">{r.percentDv ? `${r.percentDv.declared.toString()}%` : ""}</td>
                  <td className="py-1">{r.perContainerUnrounded ? fmt(r.perContainerUnrounded.toString(), 3) : "—"}</td>
                  <td className="py-1">{r.per100mlUnrounded ? fmt(r.per100mlUnrounded.toString(), 3) : "—"}</td>
                  <td className="py-1 pl-3 text-left text-xs text-muted"><span className="whitespace-nowrap">{r.declared ? `21 CFR 101.9${r.declared.paragraph}` : ""}</span>{r.declared?.reviewStatus === "needs_verification" && <> <Badge tone="amber">Needs verification</Badge></>}</td>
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
          {f.severity === "blocking" ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : f.severity === "warning" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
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
  const suffix = draft.isSample ? "_SAMPLE" : isDraft ? "_DRAFT" : "";
  const statusText = draft.isSample ? "SAMPLE DATA - fictional project, not for packaging" : isDraft ? "DRAFT - unresolved issues" : "Passed all implemented checks";

  const exportJson = () => {
    const comp = computeDraft(draft);
    download(`${base}${suffix}_calculation.json`, "application/json", JSON.stringify({
      status: statusText,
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
    const header = [`# ${draft.productName || "Untitled"}${isDraft ? ` (${statusText})` : ""}`, `# Serving size: ${facts?.servingSizeText ?? "n/a"}`];
    download(`${base}${suffix}_nutrition.csv`, "text/csv", [...header, ...rows.map((r) => r.map((c) => sanitizeCsvCell(String(c))).join(","))].join("\n"));
  };

  return (
    <>
      <Card title="Data exports">
        <div className="space-y-3 text-sm">
          {draft.isSample ? (
            <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />This is a fictional sample project, so data exports are marked as sample data, not final values.</p>
          ) : isDraft ? (
            <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Unresolved issues remain, so exports are marked DRAFT. Resolve the items in Review to export final values.</p>
          ) : (
            <p className="rounded-md bg-success-soft p-3 text-success">{facts!.scopeStatement}</p>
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
          {revError && <p role="alert" className="text-sm text-danger">{revError}</p>}
          {draft.history.length === 0 ? <p className="text-sm text-muted">No saved revisions yet.</p> : (
            <ul className="divide-y divide-line text-sm">
              {[...draft.history].reverse().map((h) => (
                <li key={h.revision} className="flex items-center justify-between gap-2 py-1.5">
                  <span><b>Rev {h.revision}</b> · {new Date(h.savedAt).toLocaleString()} · {h.note}</span>
                  <Button variant="ghost" onClick={() => setDraft({ ...JSON.parse(JSON.stringify(h.snapshot)), id: draft.id, history: draft.history, updatedAt: new Date().toISOString() })}>Restore</Button>
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-muted">Each revision is a permanent snapshot stored with your workspace, along with the calculation engine and rule set versions. Restoring copies it into the working draft; nothing is overwritten.</p>
        </div>
      </Card>
    </>
  );
}

/* ---------- Side panel ---------- */

function LivePanel({ draft, comp, blocking, onReview }: { draft: FormulationDraft; comp: DraftComputation; blocking: Finding[]; onReview: () => void }) {
  const [scale, setScale] = useState<"fit" | "actual">("fit");
  const facts = comp.facts;
  const status = exportStatus(draft, comp);
  const label = useMemo(() => (facts ? renderNutritionFactsSvg(facts, { widthIn: 2.5, draftNote: status.note }) : null), [facts, status.note]);
  const row = (n: NutrientId) => facts?.rows.find((r) => r.nutrientId === n);
  const added = row("added_sugars");
  const warnings = comp.findings.filter((f) => f.severity === "warning").length;
  return (
    <aside aria-label="Live label preview and summary" className="no-print space-y-3 xl:sticky xl:top-20 xl:self-start">
      <Card kicker="Live preview" title={label ? "Your label is taking shape" : "Label preview"} actions={label && (
        <div role="group" aria-label="Preview scale" className="flex gap-1">
          <Button size="sm" variant={scale === "fit" ? "primary" : "secondary"} aria-pressed={scale === "fit"} onClick={() => setScale("fit")}>Fit</Button>
          <Button size="sm" variant={scale === "actual" ? "primary" : "secondary"} aria-pressed={scale === "actual"} onClick={() => setScale("actual")}>Actual size</Button>
        </div>
      )}>
        {label ? (
          <div tabIndex={0} role="region" aria-label="Label preview (scrolls at actual size)" className="overflow-auto rounded-[var(--radius-control)] border border-line bg-white p-3">
            {/* The label is rendered by the label module in black and white, independent of the app theme. */}
            <div
              role="img"
              aria-label="Live Nutrition Facts label preview"
              className={cx("mx-auto [&>svg]:h-auto", scale === "fit" ? "max-w-[280px] [&>svg]:w-full" : "w-max")}
              dangerouslySetInnerHTML={{ __html: label.svg }}
            />
          </div>
        ) : (
          <EmptyState title="No label yet" art={<Art name="label-sticker" className="h-14 w-14" />}>
            Add ingredients, the batch yield and a container. The label appears here as soon as the numbers add up.
          </EmptyState>
        )}
      </Card>

      <Card title="Batch summary">
        <dl className="tabular space-y-2 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-muted">Ingredients</dt><dd>{draft.lines.length}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Batch quantity</dt><dd>{comp.calculation ? `${fmt(comp.calculation.totalIngredientMassG.div(1000).toString(), 2)} kg` : "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Finished yield</dt><dd>{draft.finishedYield.value ? `${draft.finishedYield.value} ${UNIT_OPTIONS.find((u) => u.value === draft.finishedYield.unit)?.label}` : "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Container</dt><dd>{draft.container.value} {UNIT_OPTIONS.find((u) => u.value === draft.container.unit)?.label}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Serving size</dt><dd className="text-right">{facts?.servingSizeText ?? "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Added sugars / container</dt><dd>{added?.perContainerUnrounded ? `${fmt(added.perContainerUnrounded.toString(), 2)} g` : "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Ingredient data coverage</dt><dd>{comp.coverage.complete}/{comp.coverage.total}</dd></div>
        </dl>
        <div className="mt-1"><Progress value={comp.coverage.complete} max={comp.coverage.total} label="Ingredient data coverage" /></div>
      </Card>

      {blocking.length > 0 ? (
        <Alert tone="danger" title="Final export unavailable">
          <p className="text-xs">{blocking[0].message}{blocking.length > 1 ? ` (+${blocking.length - 1} more)` : ""}</p>
          <Button size="sm" variant="ghost" className="mt-1 -ml-2 text-danger" onClick={onReview}>See all issues</Button>
        </Alert>
      ) : facts ? (
        <Alert tone="success" title="Ready for review">
          <p className="text-xs">No blocking issues.{warnings ? ` ${warnings} warning${warnings > 1 ? "s" : ""} to check in Review.` : ""}{draft.isSample ? " Sample projects always export with a SAMPLE marking." : ""}</p>
        </Alert>
      ) : null}
    </aside>
  );
}
