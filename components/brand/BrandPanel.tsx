import { Art } from "./Art";
import { AutoCalculationIcon, BatchInputIcon, ExportIcon, IngredientAnalysisIcon, LabelPanelIcon } from "./icons";

/** What the app does today, in the order the workflow runs. Each line describes something that exists. */
const STEPS = [
  { Icon: BatchInputIcon, title: "Batch input", body: "Upload a batch sheet or type in your recipe." },
  { Icon: IngredientAnalysisIcon, title: "Ingredient analysis", body: "Attach nutrient data to each ingredient, from USDA FoodData Central or your supplier." },
  { Icon: AutoCalculationIcon, title: "Auto calculation", body: "Per-serving amounts, rounding and % Daily Value are worked out for you." },
  { Icon: LabelPanelIcon, title: "Nutrition Facts panel", body: "The panel is drawn as you work, with every open issue listed." },
  { Icon: ExportIcon, title: "Export", body: "Download the label as PDF, PNG or SVG, with a calculation report." },
] as const;

/** The brand side of the sign-in pages: the approved illustration and the five workflow steps. */
export function BrandPanel() {
  return (
    <aside aria-label="What this app does" className="space-y-5">
      <Art name="hero-beverages" className="mx-auto h-auto w-full max-w-[300px] lg:max-w-[340px]" />
      <div>
        <p className="font-display text-2xl leading-tight text-ink sm:text-3xl">Good things are brewing.</p>
        <p className="mt-1 text-sm text-muted">Turn a batch sheet into a Nutrition Facts label you can trace back to every ingredient.</p>
      </div>
      <ol className="space-y-3">
        {STEPS.map(({ Icon, title, body }) => (
          <li key={title} className="flex items-start gap-3">
            <Icon className="h-9 w-9 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-ink">{title}</p>
              <p className="text-sm text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      <p className="text-xs text-muted">Generated labels are not FDA-approved or guaranteed compliant. Results depend on the ingredient data you provide and should be reviewed by a qualified professional.</p>
    </aside>
  );
}
