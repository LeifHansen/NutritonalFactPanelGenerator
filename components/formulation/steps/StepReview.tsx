import type { Finding } from "@/lib/calculations/engine";
import type { NutritionFactsResult } from "@/lib/regulatory/fda/nutritionFacts";
import { Badge, Card } from "@/components/shared/ui";
import { FindingList } from "../FindingList";
import { fmt } from "../format";

/** Stage 4: every declared value next to its unrounded source and the rule that rounded it. */
export function StepReview({ facts, findings, labelingFindings }: { facts: NutritionFactsResult | null; findings: Finding[]; labelingFindings: Finding[] }) {
  const labeling = labelingFindings.length > 0 && <Card title="Ingredient statement and allergen issues"><FindingList findings={labelingFindings} /></Card>;
  if (!facts) return <><Card title="Review"><p className="text-sm text-muted">Add ingredients, a batch yield and a container size to see results.</p><FindingList findings={findings} /></Card>{labeling}</>;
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
      {labeling}
    </>
  );
}
