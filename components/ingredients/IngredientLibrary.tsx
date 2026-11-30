"use client";
import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { IngredientProfile } from "@/lib/formulation/draft";
import { ApiError, deleteIngredient, listIngredients, saveIngredient } from "@/lib/formulation/api";
import { Badge, Button, Card } from "@/components/shared/ui";
import { IngredientEditor, blankProfile } from "./IngredientEditor";
import { UsdaSearch } from "./UsdaSearch";

export function IngredientLibrary() {
  const [items, setItems] = useState<IngredientProfile[] | null>(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<IngredientProfile | null>(null);
  const [mode, setMode] = useState<"none" | "custom" | "usda">("none");
  const refresh = useCallback(() => {
    listIngredients().then(setItems).catch((e) => setError(e instanceof ApiError ? e.message : "Could not load ingredients."));
  }, []);
  useEffect(refresh, [refresh]);
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      refresh();
      setMode("none");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "That did not work. Try again.");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold">Ingredients</h1>
          <p className="text-sm text-slate-600">Your private ingredient library. Editing an ingredient creates a new revision; formulations keep the revision they used.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="primary" onClick={() => { setEditing(blankProfile()); setMode("custom"); }}><Plus className="h-4 w-4" />Add ingredient</Button>
          <Button onClick={() => { setEditing(null); setMode("usda"); }}>Add from USDA</Button>
        </div>
      </div>
      {mode === "custom" && editing && (
        <Card title={editing.revision ? `Edit ${editing.name}` : "New ingredient"}>
          <IngredientEditor initial={editing} onSave={(p) => run(() => saveIngredient(p))} onCancel={() => setMode("none")} />
        </Card>
      )}
      {mode === "usda" && (
        <Card title="Add from USDA FoodData Central" actions={<Button variant="ghost" onClick={() => setMode("none")}>Close</Button>}>
          <UsdaSearch onPick={(p) => run(() => saveIngredient({ ...p, verification: "suggested_match" }))} />
          <p className="mt-2 text-xs text-slate-500">USDA ingredients are added as suggested matches. Confirm each one, set its density and classify its sugars when you use it in a formulation.</p>
        </Card>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Card>
        {items === null ? <p className="text-sm text-slate-500">Loading ingredients…</p> : items.length === 0 ? <p className="text-sm text-slate-500">No ingredients yet.</p> : (
          <ul className="divide-y divide-slate-100">
            {items.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <div>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.sourceNote || (p.source === "usda" ? "USDA" : "User-provided")} · revision {p.revision}</div>
                </div>
                <div className="flex items-center gap-1">
                  <Badge tone={p.verification === "suggested_match" ? "amber" : "green"}>{p.verification === "suggested_match" ? "Unconfirmed" : p.source === "usda" ? "USDA" : "User-provided"}</Badge>
                  {p.source === "custom" && <Button variant="ghost" onClick={() => { setEditing(p); setMode("custom"); }}>Edit</Button>}
                  <Button variant="danger" aria-label={`Delete ${p.name}`} onClick={() => { if (window.confirm(`Delete ${p.name} from your library? Formulations keep their own copy.`)) { void run(() => deleteIngredient(p.id)); } }}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
