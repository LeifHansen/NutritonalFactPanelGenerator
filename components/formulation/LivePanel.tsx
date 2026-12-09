"use client";
import { useMemo, useState } from "react";
import { LabelPanelIcon } from "@/components/brand/icons";
import { unitLabel, type DraftComputation, type FormulationDraft } from "@/lib/formulation/draft";
import { renderNutritionFactsSvg } from "@/lib/exports/nutritionFactsSvg";
import { exportStatus } from "@/lib/exports/status";
import { Alert, Button, Card, EmptyState, Progress, cx } from "@/components/shared/ui";
import { fmt } from "./format";

/** Side panel: the live label, a batch summary and whether final export is possible. */
export function LivePanel({ draft, comp, onReview }: { draft: FormulationDraft; comp: DraftComputation; onReview: () => void }) {
  const [scale, setScale] = useState<"fit" | "actual">("fit");
  const facts = comp.facts;
  const note = exportStatus(draft, comp).note;
  const label = useMemo(() => (facts ? renderNutritionFactsSvg(facts, { widthIn: 2.5, draftNote: note }) : null), [facts, note]);
  const added = facts?.rows.find((r) => r.nutrientId === "added_sugars");
  const blocking = comp.findings.filter((f) => f.severity === "blocking");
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
          <EmptyState title="No label yet" art={<LabelPanelIcon className="h-14 w-14" />}>
            Add ingredients, the batch yield and a container. The label appears here as soon as the numbers add up.
          </EmptyState>
        )}
      </Card>

      <Card title="Batch summary">
        <dl className="tabular space-y-2 text-sm">
          <div className="flex justify-between gap-2"><dt className="text-muted">Ingredients</dt><dd>{draft.lines.length}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Batch quantity</dt><dd>{comp.calculation ? `${fmt(comp.calculation.totalIngredientMassG.div(1000).toString(), 2)} kg` : "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Finished yield</dt><dd>{draft.finishedYield.value ? `${draft.finishedYield.value} ${unitLabel(draft.finishedYield.unit)}` : "—"}</dd></div>
          <div className="flex justify-between gap-2"><dt className="text-muted">Container</dt><dd>{draft.container.value} {unitLabel(draft.container.unit)}</dd></div>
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
