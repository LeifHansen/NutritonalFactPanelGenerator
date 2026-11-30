"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Copy, Trash2 } from "lucide-react";
import { FormulationDraft, CATEGORY_OPTIONS, computeDraft, duplicateDraft } from "@/lib/formulation/draft";
import { deleteDraft, listDrafts, saveDraft } from "@/lib/formulation/storage";
import { Badge, Button, Input } from "@/components/shared/ui";

export function useDrafts() {
  const [drafts, setDrafts] = useState<FormulationDraft[] | null>(null);
  useEffect(() => setDrafts(listDrafts()), []);
  return [drafts, () => setDrafts(listDrafts())] as const;
}

export function FormulationList({ limit, showSearch = false }: { limit?: number; showSearch?: boolean }) {
  const [drafts, refresh] = useDrafts();
  const [q, setQ] = useState("");
  if (!drafts) return null;
  const filtered = drafts.filter((d) => !q || `${d.productName} ${d.sku} ${d.brand}`.toLowerCase().includes(q.toLowerCase())).slice(0, limit);
  return (
    <div className="space-y-3">
      {showSearch && <Input placeholder="Search by product name, SKU or brand" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />}
      {filtered.length === 0 ? <p className="text-sm text-slate-500">No formulations yet.</p> : (
        <ul className="divide-y divide-slate-100">
          {filtered.map((d) => {
            const c = computeDraft(d);
            const blocking = c.findings.filter((f) => f.severity === "blocking").length;
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <div className="min-w-0">
                  <Link href={`/formulations/${d.id}`} className="font-medium text-slate-900 hover:underline">{d.productName || "Untitled beverage"}</Link>
                  <div className="text-xs text-slate-500">
                    {[d.brand, d.sku, CATEGORY_OPTIONS.find((o) => o.value === d.category)?.label, `${d.lines.length} ingredients`, `updated ${new Date(d.updatedAt).toLocaleDateString()}`].filter(Boolean).join(" · ")}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  {blocking ? <Badge tone="amber">{blocking} to resolve</Badge> : <Badge tone="green">Ready</Badge>}
                  <Button variant="ghost" aria-label="Duplicate" onClick={() => { saveDraft(duplicateDraft(d)); refresh(); }}><Copy className="h-4 w-4" /></Button>
                  <Button variant="danger" aria-label="Delete" onClick={() => { if (window.confirm(`Delete "${d.productName || "Untitled beverage"}" from this browser?`)) { deleteDraft(d.id); refresh(); } }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
