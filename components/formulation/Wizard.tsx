"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Download } from "lucide-react";
import { Art } from "@/components/brand/Art";
import { computeDraft, type DraftRevision, type FormulationDraft, type WorkingCopy } from "@/lib/formulation/draft";
import { errorMessage, getDraft } from "@/lib/formulation/api";
import { Alert, Button, EmptyState, Loading, cx } from "@/components/shared/ui";
import { LivePanel } from "./LivePanel";
import { SaveStatus, useAutosave } from "./useAutosave";
import { StepIngredients } from "./steps/StepIngredients";
import { StepPackaging } from "./steps/StepPackaging";
import { StepReview } from "./steps/StepReview";
import type { UpdateDraft } from "./types";

// The first and last stages carry the batch sheet parser and the export code (report builder,
// PDF and PNG conversion). They load when their stage opens, not with every project.
const stageLoading = () => <Loading label="Loading stage…" lines={4} />;
const StepImport = dynamic(() => import("./steps/StepImport").then((m) => m.StepImport), { loading: stageLoading });
const StepExport = dynamic(() => import("./steps/StepExport").then((m) => m.StepExport), { loading: stageLoading });

const STEPS = ["Import", "Ingredients", "Packaging", "Review", "Export"] as const;
const STEP_PARAM: Record<string, number> = { import: 0, ingredients: 1, packaging: 2, review: 3, export: 4 };

/**
 * The five-stage project workspace. This file owns the draft, autosave and stage navigation; each
 * stage lives in ./steps and the live preview in ./LivePanel.
 */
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
      .catch((e) => !cancelled && setLoadError(errorMessage(e, "Could not load this formulation.")));
    return () => { cancelled = true; };
  }, [id, init, initialStep]);

  // Every change is applied to the latest draft, never to the one captured when a handler was
  // created, so a slow save or lookup cannot overwrite what the user typed in the meantime.
  const update: UpdateDraft = useCallback((patch) => setDraft((d) => (d ? { ...d, ...(typeof patch === "function" ? patch(d) : patch) } : d)), []);
  const addRevision = useCallback((rev: DraftRevision) => setDraft((d) => (d ? { ...d, history: [...d.history, rev] } : d)), []);
  const restoreSnapshot = useCallback((snapshot: WorkingCopy) => {
    const updatedAt = new Date().toISOString();
    setDraft((d) => (d ? { ...snapshot, id: d.id, history: d.history, updatedAt } : d));
  }, []);

  // Recalculate only when a field the calculation reads has changed. Typing a product name, brand,
  // SKU or note leaves the numbers, the findings and the rendered label untouched.
  const { lines, finishedYield, container, category, energyMethod, labeling } = draft ?? ({} as Partial<FormulationDraft>);
  const comp = useMemo(() => {
    if (!lines || !finishedYield || !container || category === undefined || energyMethod === undefined) return null;
    return computeDraft({ lines, finishedYield, container, category, energyMethod, labeling });
  }, [lines, finishedYield, container, category, energyMethod, labeling]);

  if (loadError === "not_found") return <EmptyState title="Project not found" art={<Art name="berry-cluster" className="h-20 w-auto" />}>This formulation was not found in your workspace. <Link className="text-primary underline" href="/formulations">Back to projects</Link></EmptyState>;
  if (loadError) return <Alert tone="danger" live title="Could not open this project">{loadError}</Alert>;
  if (!draft || !comp) return <Loading label="Loading project…" lines={6} />;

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
          {step === 3 && <StepReview facts={comp.facts} findings={comp.findings} labelingFindings={comp.labelingFindings} />}
          {step === 4 && <StepExport draft={draft} comp={comp} update={update} flush={save.flush} onRevisionSaved={addRevision} onRestore={restoreSnapshot} />}
          <div className="no-print flex justify-between gap-2">
            <Button disabled={step === 0} onClick={() => setStep(step - 1)}>Back</Button>
            {step < STEPS.length - 1 && <Button variant="primary" onClick={() => setStep(step + 1)}>Continue to {STEPS[step + 1]}</Button>}
          </div>
        </div>
        <div className={cx("min-w-0", view === "editor" && "hidden xl:block")}>
          <LivePanel draft={draft} comp={comp} onReview={() => setStep(3)} />
        </div>
      </div>
    </div>
  );
}
