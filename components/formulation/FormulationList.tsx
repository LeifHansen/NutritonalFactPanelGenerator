"use client";
import { Art } from "@/components/brand/Art";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Trash2 } from "lucide-react";
import { FormulationDraft, CATEGORY_OPTIONS, computeDraft } from "@/lib/formulation/draft";
import { archiveDraft, duplicateDraft, errorMessage, listDrafts, restoreDraft } from "@/lib/formulation/api";
import { Badge, Button, EmptyState, Input, LinkButton, Loading } from "@/components/shared/ui";
import { SampleProjectButton } from "./SampleProjectButton";

function useDrafts(limit?: number) {
  const [drafts, setDrafts] = useState<FormulationDraft[] | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    listDrafts(limit).then((d) => { setDrafts(d); setError(""); }).catch((e) => setError(errorMessage(e, "Could not load formulations.")));
  }, [limit]);
  useEffect(refresh, [refresh]);
  return { drafts, error, refresh };
}

/**
 * `limit` asks the server for only the most recent projects (the dashboard shows eight), so a
 * large workspace is not downloaded to display a short list.
 */
export function FormulationList({ limit, showSearch = false, stage }: { limit?: number; showSearch?: boolean; stage?: "review" | "export" }) {
  const { drafts, error, refresh } = useDrafts(limit);
  // The calculation runs once per project when the list loads, not again on every keystroke in search.
  const blockingCount = useMemo(
    () => new Map((drafts ?? []).map((d) => [d.id, computeDraft(d).findings.filter((f) => f.severity === "blocking").length])),
    [drafts],
  );
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState<{ id: string; name: string } | null>(null);
  const [actionError, setActionError] = useState("");

  const run = async (fn: () => Promise<unknown>) => {
    setActionError("");
    try {
      await fn();
      refresh();
    } catch (e) {
      setActionError(errorMessage(e, "That did not work. Try again."));
    }
  };

  if (error) return <p role="alert" className="text-sm text-danger">{error}</p>;
  if (!drafts) return <Loading label="Loading projects…" />;
  const filtered = drafts.filter((d) => !q || `${d.productName} ${d.sku} ${d.brand}`.toLowerCase().includes(q.toLowerCase())).slice(0, limit);
  return (
    <div className="space-y-3">
      {showSearch && <Input aria-label="Search formulations" placeholder="Search by product name, SKU or brand" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />}
      {archived && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-canvas-deep px-3 py-2 text-sm">
          <span>Deleted “{archived.name}”.</span>
          <Button variant="ghost" onClick={() => run(async () => { await restoreDraft(archived.id); setArchived(null); })}>Undo</Button>
        </div>
      )}
      {actionError && <p role="alert" className="text-sm text-danger">{actionError}</p>}
      {filtered.length === 0 ? (
        q ? <p className="text-sm text-muted">No projects match “{q}”.</p> : (
          <EmptyState
            title="No batches yet"
            art={<Art name="measuring-cup" className="h-16 w-16" />}
            action={<><LinkButton href="/formulations/new" variant="primary">Start a new batch</LinkButton><SampleProjectButton /></>}
          >
            Upload a batch sheet or type in your ingredients. Or try the fictional sample project to see the whole workflow.
          </EmptyState>
        )
      ) : (
        <ul className="divide-y divide-line">
          {filtered.map((d) => {
            const blocking = blockingCount.get(d.id) ?? 0;
            const name = d.productName || "Untitled beverage";
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <Link href={`/formulations/${d.id}${stage ? `?step=${stage}` : ""}`} className="break-words font-semibold text-ink hover:underline">{name}</Link>
                  <div className="text-xs text-muted">
                    {[d.brand, d.sku, CATEGORY_OPTIONS.find((o) => o.value === d.category)?.label, `${d.lines.length} ingredients`, `updated ${new Date(d.updatedAt).toLocaleDateString()}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {d.isSample && <Badge tone="teal">Sample</Badge>}
                  {blocking ? <Badge tone="amber">{blocking} to resolve</Badge> : <Badge tone="green">Ready for review</Badge>}
                  <Button variant="ghost" aria-label={`Duplicate ${name}`} onClick={() => run(() => duplicateDraft(d.id))}><Copy className="h-4 w-4" /></Button>
                  <Button variant="danger" aria-label={`Delete ${name}`} onClick={() => run(async () => { await archiveDraft(d.id); setArchived({ id: d.id, name }); })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
