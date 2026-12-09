import { Art, type ArtName } from "./Art";
import { Badge, Card } from "@/components/shared/ui";

/**
 * Product types that are planned but cannot be chosen yet (see CATEGORY_OPTIONS in
 * lib/formulation/draft.ts, where the same types are listed as disabled). Shown as plain
 * information: nothing here is a link or a button.
 */
const PLANNED: { art: ArtName; title: string; body: string }[] = [
  { art: "hops", title: "Alcoholic beverages", body: "These follow different labeling rules, which are not built yet." },
  { art: "hemp-leaf-oil", title: "Hemp and cannabis beverages", body: "Rules differ from state to state and are not built yet." },
];

export function InDevelopment() {
  return (
    <Card kicker="In development" title="More beverage types">
      <p className="text-sm text-muted">Today the app covers conventional beverages under US FDA rules. These types are planned and cannot be selected yet.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {PLANNED.map(({ art, title, body }) => (
          <li key={title} className="flex items-center gap-3 rounded-[var(--radius-control)] border border-line bg-canvas p-3">
            <Art name={art} className="h-16 w-auto shrink-0" />
            <div>
              <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">{title}<Badge>Not available yet</Badge></p>
              <p className="text-sm text-muted">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
