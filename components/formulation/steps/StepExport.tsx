"use client";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Art } from "@/components/brand/Art";
import type { DraftComputation, DraftRevision, FormulationDraft, WorkingCopy } from "@/lib/formulation/draft";
import { getRevisionSnapshot, saveRevision } from "@/lib/formulation/api";
import { downloadText } from "@/lib/exports/browserExport";
import { exportStatus, fileBase } from "@/lib/exports/status";
import { sanitizeCsvCell } from "@/lib/imports/batchSheet";
import { Button, Card, Field, Input } from "@/components/shared/ui";
import { LabelExport } from "../LabelExport";
import type { UpdateDraft } from "../types";

interface Props {
  draft: FormulationDraft;
  comp: DraftComputation;
  update: UpdateDraft;
  /** Saves the working copy now; resolves to true once the server has it. */
  flush: (d: FormulationDraft) => Promise<boolean>;
  onRevisionSaved: (rev: DraftRevision) => void;
  onRestore: (snapshot: WorkingCopy) => void;
}

/** Stage 5: label artwork, statements, the calculation report, data exports and revisions. */
export function StepExport({ draft, comp, update, flush, onRevisionSaved, onRestore }: Props) {
  return (
    <>
      <LabelExport draft={draft} update={update} comp={comp} />
      <DataExports draft={draft} comp={comp} />
      <RevisionHistory draft={draft} flush={flush} onRevisionSaved={onRevisionSaved} onRestore={onRestore} />
    </>
  );
}

function DataExports({ draft, comp }: Pick<Props, "draft" | "comp">) {
  const { facts, findings } = comp;
  const status = exportStatus(draft, comp);
  const base = `${fileBase(draft)}${status.suffix}`;

  const exportJson = () => {
    downloadText(`${base}_calculation.json`, "application/json", JSON.stringify({
      status: status.summary,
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
    const header = [`# ${draft.productName || "Untitled"}${status.final ? "" : ` (${status.summary})`}`, `# Serving size: ${facts?.servingSizeText ?? "n/a"}`];
    downloadText(`${base}_nutrition.csv`, "text/csv", [...header, ...rows.map((r) => r.map((c) => sanitizeCsvCell(String(c))).join(","))].join("\n"));
  };

  return (
    <Card title="Data exports">
      <div className="space-y-3 text-sm">
        {draft.isSample ? (
          <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />This is a fictional sample project, so data exports are marked as sample data, not final values.</p>
        ) : !status.final ? (
          <p className="flex items-start gap-2 rounded-md bg-warning-soft p-3 text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Unresolved issues remain, so exports are marked DRAFT. Resolve the items in Review to export final values.</p>
        ) : (
          <div className="flex items-center gap-3 rounded-md bg-success-soft p-3 text-success">
            {/* The design brief asks for a small celebratory illustration once an export is final. */}
            <Art name="grapefruit" className="h-14 w-auto shrink-0" />
            <p>{facts!.scopeStatement}</p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={exportJson}>Download calculation (JSON)</Button>
          <Button onClick={exportCsv} disabled={!facts}>Download nutrition summary (CSV)</Button>
        </div>
      </div>
    </Card>
  );
}

function RevisionHistory({ draft, flush, onRevisionSaved, onRestore }: Pick<Props, "draft" | "flush" | "onRevisionSaved" | "onRestore">) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"save" | "restore" | null>(null);
  const [error, setError] = useState("");

  const run = async (kind: "save" | "restore", fn: () => Promise<void>, fallback: string) => {
    setBusy(kind);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : fallback);
    } finally {
      setBusy(null);
    }
  };
  const saveRev = () => run("save", async () => {
    if (!(await flush(draft))) throw new Error("Save the formulation before recording a revision.");
    onRevisionSaved(await saveRevision(draft.id, note || "Saved revision"));
    setNote("");
  }, "Could not save the revision.");
  /** The history lists revisions without their snapshots; one is fetched only when it is restored. */
  const restore = (revision: number) => run("restore", async () => onRestore(await getRevisionSnapshot(draft.id, revision)), "Could not load that revision.");

  return (
    <Card title="Revision history">
      <div className="space-y-3">
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Note for this revision" className="min-w-0 flex-1"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Updated sugar level per R&D" /></Field>
          <Button variant="primary" disabled={busy !== null} onClick={() => void saveRev()}>{busy === "save" ? "Saving…" : "Save revision"}</Button>
        </div>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {draft.history.length === 0 ? <p className="text-sm text-muted">No saved revisions yet.</p> : (
          <ul className="divide-y divide-line text-sm">
            {[...draft.history].reverse().map((h) => (
              <li key={h.revision} className="flex items-center justify-between gap-2 py-1.5">
                <span><b>Rev {h.revision}</b> · {new Date(h.savedAt).toLocaleString()} · {h.note}</span>
                <Button variant="ghost" disabled={busy !== null} onClick={() => void restore(h.revision)}>Restore</Button>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-muted">Each revision is a permanent snapshot stored with your workspace, along with the calculation engine and rule set versions. Restoring copies it into the working draft; nothing is overwritten.</p>
      </div>
    </Card>
  );
}
