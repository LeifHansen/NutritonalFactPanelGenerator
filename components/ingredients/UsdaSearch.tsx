"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import type { UsdaFoodNormalized } from "@/services/usda/mapping";
import { IngredientProfile, newId } from "@/lib/formulation/draft";
import { getUsdaFood, searchUsda, type UsdaHit } from "@/lib/formulation/api";
import { Badge, Button, Input } from "@/components/shared/ui";

function usdaToProfile(food: UsdaFoodNormalized, name: string): IngredientProfile {
  return {
    id: newId(),
    name,
    source: "usda",
    fdcId: food.fdcId,
    usdaDataType: food.dataType,
    usdaDescription: food.description,
    sourceNote: `USDA FoodData Central ${food.fdcId} (${food.dataType}${food.publishedDate ? `, ${food.publishedDate}` : ""})`,
    addedSugar: "unknown",
    verification: "suggested_match",
    nutrients: food.nutrients,
    warnings: food.warnings,
    revision: 0,
    updatedAt: new Date().toISOString(),
  };
}

/** Ranked USDA suggestions. Picking one creates a *suggested* match that the user must confirm. */
export function UsdaSearch({ initialQuery = "", onPick }: { initialQuery?: string; onPick: (p: IngredientProfile) => void }) {
  const [q, setQ] = useState(initialQuery);
  const [branded, setBranded] = useState(false);
  const [hits, setHits] = useState<UsdaHit[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<number | "search" | null>(null);

  const search = async () => {
    setBusy("search");
    setError("");
    try {
      setHits(await searchUsda(q, branded ? ["Foundation", "SR Legacy", "Branded"] : ["Foundation", "SR Legacy"]));
    } catch (e) {
      setError((e as Error).message);
      setHits(null);
    } finally {
      setBusy(null);
    }
  };

  const pick = async (h: UsdaHit) => {
    setBusy(h.fdcId);
    setError("");
    try {
      onPick(usdaToProfile(await getUsdaFood(h.fdcId), h.description));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); search(); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search USDA FoodData Central, e.g. sugars granulated" className="min-w-0 flex-1" />
        <Button type="submit" disabled={!q.trim() || busy === "search"}><Search className="h-4 w-4" />Search</Button>
        <label className="flex items-center gap-1 text-xs text-muted">
          <input type="checkbox" checked={branded} onChange={(e) => setBranded(e.target.checked)} /> Include branded products
        </label>
      </form>
      {error && <p className="text-sm text-danger">{error}</p>}
      {hits && hits.length === 0 && <p className="text-sm text-muted">No USDA matches. Try a simpler name, or enter the ingredient manually.</p>}
      {hits && hits.length > 0 && (
        <ul className="divide-y divide-line rounded-md border border-line">
          {hits.map((h) => (
            <li key={h.fdcId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate">{h.description}</div>
                <div className="flex gap-1 text-xs text-muted">
                  <Badge>{h.dataType}</Badge>
                  <span>FDC {h.fdcId}</span>
                  {h.brandOwner && <span>· {h.brandOwner}</span>}
                </div>
              </div>
              <Button onClick={() => pick(h)} disabled={busy !== null}>{busy === h.fdcId ? "Loading…" : "Use"}</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
