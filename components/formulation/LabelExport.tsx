"use client";
import { useMemo, useState } from "react";
import { Download, FileText, Printer } from "lucide-react";
import type { DraftComputation, FormulationDraft } from "@/lib/formulation/draft";
import { MIN_WIDTH_IN, renderNutritionFactsSvg } from "@/lib/exports/nutritionFactsSvg";
import { buildAuditReportHtml } from "@/lib/exports/auditReport";
import { downloadBlob, downloadText, svgToPdf, svgToPng } from "@/lib/exports/browserExport";
import { Badge, Button, Card, Field, Input } from "@/components/shared/ui";

export function fileBase(d: FormulationDraft) {
  return (d.productName || "formulation").replace(/[^\w-]+/g, "_").replace(/^_+|_+$/g, "");
}

/** Status shared by every export: final only when nothing blocks and the project is not sample data. */
export function exportStatus(d: FormulationDraft, c: DraftComputation, renderErrors: string[] = []) {
  if (d.isSample) return { final: false, note: "SAMPLE DATA – NOT FOR PACKAGING", suffix: "_SAMPLE" };
  const blocked = !c.facts?.finalExportAllowed || renderErrors.length > 0;
  return blocked ? { final: false, note: "DRAFT – NOT FOR PACKAGING – UNRESOLVED ISSUES", suffix: "_DRAFT" } : { final: true, note: null, suffix: "" };
}

export function LabelExport({ draft, update, comp }: { draft: FormulationDraft; update: (p: Partial<FormulationDraft>) => void; comp: DraftComputation }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const widthText = draft.labeling?.labelWidthIn ?? "2.5";
  const widthIn = Number(widthText);
  const widthValid = Number.isFinite(widthIn) && widthIn > 0 && widthIn <= 12;
  const pre = useMemo(() => (comp.facts && widthValid ? renderNutritionFactsSvg(comp.facts, { widthIn }) : null), [comp.facts, widthIn, widthValid]);
  const status = exportStatus(draft, comp, pre?.errors);
  const label = useMemo(() => (comp.facts && widthValid ? renderNutritionFactsSvg(comp.facts, { widthIn, draftNote: status.note }) : null), [comp.facts, widthIn, widthValid, status.note]);
  const base = fileBase(draft);
  const setLabeling = (patch: NonNullable<FormulationDraft["labeling"]>) => update({ labeling: { ...draft.labeling, ...patch } });

  const run = async (key: string, fn: () => Promise<void> | void) => {
    setBusy(key);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const statementUsed = draft.labeling?.statementOverride?.trim() || comp.statement.text;
  const reportHtml = () => buildAuditReportHtml(draft, comp);
  const labelingBlocking = comp.labelingFindings.filter((f) => f.severity === "blocking");

  return (
    <>
      <Card title="Nutrition Facts label" actions={status.final ? <Badge tone="green">Final export available</Badge> : <Badge tone="amber">{draft.isSample ? "Sample data" : "Draft only"}</Badge>}>
        {!comp.facts ? (
          <p className="text-sm text-muted">The label appears once ingredients, the batch yield and the container are set.</p>
        ) : (
          <div className="grid gap-4 md:grid-cols-[auto_minmax(0,1fr)]">
            <div tabIndex={0} role="region" aria-label="Label artwork" className="overflow-auto rounded-md border border-line bg-white p-3">
              {label && <div aria-label="Nutrition Facts label preview" dangerouslySetInnerHTML={{ __html: label.svg }} />}
            </div>
            <div className="space-y-3 text-sm">
              <Field label="Panel width (inches)" hint={`Standard vertical format. Minimum ${MIN_WIDTH_IN} in. Height follows the content: ${label ? (label.panelHeightPt / 72).toFixed(2) : "—"} in.`}>
                <Input inputMode="decimal" className="w-28" value={widthText} onChange={(e) => setLabeling({ labelWidthIn: e.target.value })} />
              </Field>
              {!widthValid && <p className="text-danger">Enter a width between 0 and 12 inches.</p>}
              {pre?.errors.map((e, i) => <p key={i} className="text-danger">{e}</p>)}
              {!status.final && (
                <p className="rounded-md bg-warning-soft p-2 text-warning">
                  {draft.isSample ? "This is a fictional sample project, so every export is marked SAMPLE." : "Exports carry a DRAFT band above the panel until the blocking issues in Review are resolved."}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button disabled={!label || busy !== null} onClick={() => run("svg", () => downloadText(`${base}${status.suffix}_nutrition_facts.svg`, "image/svg+xml", label!.svg))}><Download className="h-4 w-4" />SVG</Button>
                <Button disabled={!label || busy !== null} onClick={() => run("pdf", async () => downloadBlob(`${base}${status.suffix}_nutrition_facts.pdf`, await svgToPdf(label!.svg, label!.widthPt, label!.heightPt)))}><Download className="h-4 w-4" />{busy === "pdf" ? "Building…" : "PDF (vector)"}</Button>
                <Button disabled={!label || busy !== null} onClick={() => run("png300", async () => downloadBlob(`${base}${status.suffix}_nutrition_facts_300dpi.png`, await svgToPng(label!.svg, label!.widthPt, label!.heightPt, 300)))}><Download className="h-4 w-4" />PNG 300 DPI</Button>
                <Button disabled={!label || busy !== null} onClick={() => run("png600", async () => downloadBlob(`${base}${status.suffix}_nutrition_facts_600dpi.png`, await svgToPng(label!.svg, label!.widthPt, label!.heightPt, 600)))}><Download className="h-4 w-4" />PNG 600 DPI</Button>
              </div>
              {error && <p className="text-danger">{error}</p>}
              <p className="text-xs text-muted">Typography and rule weights follow 21 CFR 101.9(d) as encoded in this app and still need verification by a reviewer. Check a printed proof at actual size before use.</p>
            </div>
          </div>
        )}
      </Card>

      <Card title="Ingredient statement and allergens">
        <div className="space-y-4 text-sm">
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Generated (descending order of predominance by weight)</p>
            <p className="rounded-md border border-line bg-white p-2">{comp.statement.text ?? <span className="text-muted">Not available yet.</span>}</p>
            {comp.statement.excluded.length > 0 && <p className="mt-1 text-xs text-muted">Not declared: {comp.statement.excluded.map((e) => `${e.name} (${e.reason})`).join("; ")}</p>}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={Boolean(draft.labeling?.twoPercentRule)} onChange={(e) => setLabeling({ twoPercentRule: e.target.checked })} />
            Group ingredients at 2% or less after &quot;Contains 2% or less of&quot; (21 CFR 101.4(a)(2))
          </label>
          <Field label="Statement used on the label (optional edit)" hint="Edits are kept, reported in the calculation report, and flagged when they differ from the generated text.">
            <textarea className="w-full rounded-md border border-line-strong p-2 text-sm" rows={3} value={draft.labeling?.statementOverride ?? ""} placeholder={comp.statement.text ?? ""} onChange={(e) => setLabeling({ statementOverride: e.target.value })} />
          </Field>
          <div>
            <p className="mb-1 text-xs font-medium text-muted">Allergen declaration</p>
            <p className="rounded-md border border-line bg-white p-2">{comp.allergens.statement ?? "No major allergens declared by the ingredient records."}</p>
            {comp.allergens.unknown.length > 0 && (
              <ul className="mt-2 space-y-1 text-warning">
                {comp.allergens.unknown.map((u) => <li key={u.lineId}><b>{u.name}</b>: allergen status unknown ({u.allergens.length === 9 ? "all nine" : u.allergens.join(", ")})</li>)}
              </ul>
            )}
            <p className="mt-1 text-xs text-muted">Precautionary (&quot;may contain&quot;) statements are not generated; they need a manufacturing risk assessment.</p>
          </div>
          {labelingBlocking.length > 0 && <ul className="space-y-1 text-danger">{labelingBlocking.map((f, i) => <li key={i}>{f.message}</li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            <Button disabled={!statementUsed} onClick={() => downloadText(`${base}${status.suffix || (labelingBlocking.length ? "_DRAFT" : "")}_ingredients_allergens.txt`, "text/plain", [status.note || (labelingBlocking.length ? "DRAFT – UNRESOLVED ISSUES" : ""), statementUsed ?? "", comp.allergens.statement ?? ""].filter(Boolean).join("\n\n"))}><Download className="h-4 w-4" />Statement (TXT)</Button>
          </div>
        </div>
      </Card>

      <Card title="Calculation report">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <p className="w-full text-muted">Every input, source, conversion, contribution and rounding rule, so a reviewer can reproduce the label values.</p>
          <Button onClick={() => downloadText(`${base}${status.suffix}_calculation_report.html`, "text/html", reportHtml())}><FileText className="h-4 w-4" />Download report (HTML)</Button>
          <Button onClick={() => {
            const w = window.open("", "_blank");
            if (!w) return setError("Allow pop-ups to open the printable report.");
            w.document.write(reportHtml());
            w.document.close();
            w.focus();
            w.print();
          }}><Printer className="h-4 w-4" />Print or save as PDF</Button>
        </div>
      </Card>
    </>
  );
}
