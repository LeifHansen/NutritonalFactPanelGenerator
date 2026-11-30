"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Trash2 } from "lucide-react";
import { FormulationDraft, CATEGORY_OPTIONS, computeDraft } from "@/lib/formulation/draft";
import { ApiError, archiveDraft, duplicateDraft, listDrafts, restoreDraft } from "@/lib/formulation/api";
import { Badge, Button, Input } from "@/components/shared/ui";

export function useDrafts() {
  const [drafts, setDrafts] = useState<FormulationDraft[] | null>(null);
  const [error, setError] = useState("");
  const refresh = useCallback(() => {
    listDrafts().then((d) => { setDrafts(d); setError(""); }).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load formulations."));
  }, []);
  useEffect(refresh, [refresh]);
  return { drafts, error, refresh };
}

export function FormulationList({ limit, showSearch = false }: { limit?: number; showSearch?: boolean }) {
  const { drafts, error, refresh } = useDrafts();
  const [q, setQ] = useState("");
  const [archived, setArchived] = useState<{ id: string; name: string } | null>(null);
  const [actionError, setActionError] = useState("");

  const run = async (fn: () => Promise<unknown>) => {
    setActionError("");
    try {
      await fn();
      refresh();
    } catch (e) {
      setActionError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    }
  };

  if (error) return <p role="alert" className="text-sm text-red-700">{error}</p>;
  if (!drafts) return <p className="text-sm text-slate-500">Loading formulations…</p>;
  const filtered = drafts.filter((d) => !q || `${d.productName} ${d.sku} ${d.brand}`.toLowerCase().includes(q.toLowerCase())).slice(0, limit);
  return (
    <div className="space-y-3">
      {showSearch && <Input aria-label="Search formulations" placeholder="Search by product name, SKU or brand" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />}
      {archived && (
        <div role="status" className="flex flex-wrap items-center gap-2 rounded-md bg-slate-100 px-3 py-2 text-sm">
          <span>Deleted “{archived.name}”.</span>
          <Button variant="ghost" onClick={() => run(async () => { await restoreDraft(archived.id); setArchived(null); })}>Undo</Button>
        </div>
      )}
      {actionError && <p role="alert" className="text-sm text-red-700">{actionError}</p>}
      {filtered.length === 0 ? <p className="text-sm text-slate-500">No formulations yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {filtered.map((d) => {
            const c = computeDraft(d);
            const blocking = c.findings.filter((f) => f.severity === "blocking").length;
            const name = d.productName || "Untitled beverage";
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <Link href={`/formulations/${d.id}`} className="font-medium text-slate-900 hover:underline">{name}</Link>
                  <div className="text-xs text-slate-500">
                    {[d.isSample ? "Sample" : "", d.brand, d.sku, CATEGORY_OPTIONS.find((o) => o.value === d.category)?.label, `${d.lines.length} ingredients`, `updated ${new Date(d.updatedAt).toLocaleDateString()}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {blocking ? <Badge tone="amber">{blocking} to resolve</Badge> : <Badge tone="green">Ready</Badge>}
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
