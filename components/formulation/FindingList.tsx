import { AlertTriangle, CircleAlert, Info } from "lucide-react";
import { bySeverity, type Finding } from "@/lib/calculations/engine";
import type { DraftLine } from "@/lib/formulation/draft";

/** Findings, most severe first. Each severity has its own icon as well as its own color. */
export function FindingList({ findings, lines }: { findings: Finding[]; lines?: DraftLine[] }) {
  if (!findings.length) return null;
  return (
    <ul className="mt-3 space-y-1.5">
      {[...findings].sort(bySeverity).map((f, i) => (
        <li key={i} className="flex items-start gap-2 text-sm">
          {f.severity === "blocking" ? <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-danger" /> : f.severity === "warning" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted" />}
          <span>{f.message}{f.nutrientId && f.code === "NUTRIENT_DATA_MISSING" && lines ? ` (${lines.filter((l) => !l.profile).length} unmatched line(s))` : ""}</span>
        </li>
      ))}
    </ul>
  );
}
