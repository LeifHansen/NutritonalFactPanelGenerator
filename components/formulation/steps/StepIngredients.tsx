"use client";
import { Fragment, useCallback, useEffect, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { UNIT_OPTIONS, hasUnknownNutrients, lineMassG, newId, type DraftComputation, type DraftLine, type FormulationDraft, type IngredientProfile } from "@/lib/formulation/draft";
import { errorMessage, listIngredients } from "@/lib/formulation/api";
import { dec } from "@/lib/decimal";
import type { Unit } from "@/lib/units";
import { Badge, Button, Card, Input, Select } from "@/components/shared/ui";
import { FindingList } from "../FindingList";
import { fmt } from "../format";
import type { UpdateDraft } from "../types";
import { MatchPanel } from "./MatchPanel";

const VERIFIED_LABEL: Record<IngredientProfile["verification"], string> = {
  confirmed_usda: "Confirmed USDA match",
  user_provided: "User-provided data",
  verified_supplier: "Verified supplier data",
  lab_verified: "Lab-verified data",
  suggested_match: "",
};

function statusBadge(l: DraftLine) {
  const p = l.profile;
  if (!p) return <Badge tone="red">Missing data</Badge>;
  if (p.verification === "suggested_match") return <Badge tone="amber">Suggested match</Badge>;
  if (hasUnknownNutrients(p)) return <Badge tone="amber">Review required</Badge>;
  return <Badge tone="green">{VERIFIED_LABEL[p.verification]}</Badge>;
}

/**
 * The organization's ingredient library, loaded the first time a match panel opens and then
 * shared by every line, instead of once per panel.
 */
function useIngredientLibrary(needed: boolean) {
  const [items, setItems] = useState<IngredientProfile[] | null>(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => {
    listIngredients().then((found) => { setItems(found); setError(""); }).catch((e) => setError(errorMessage(e, "Could not load your ingredients.")));
  }, []);
  const load = needed && items === null;
  useEffect(() => { if (load) reload(); }, [load, reload]);
  return { items, error, reload };
}

/** Stage 2: the ingredient lines and the nutrient data matched to each one. */
export function StepIngredients({ draft, update, comp }: { draft: FormulationDraft; update: UpdateDraft; comp: DraftComputation }) {
  const [open, setOpen] = useState<string | null>(null);
  const library = useIngredientLibrary(open !== null);
  const setLine = (lineId: string, patch: Partial<DraftLine>) => update((d) => ({ lines: d.lines.map((l) => (l.lineId === lineId ? { ...l, ...patch } : l)) }));
  const removeLine = (lineId: string) => update((d) => ({ lines: d.lines.filter((l) => l.lineId !== lineId) }));
  const addLine = () => {
    const line: DraftLine = { lineId: newId(), name: "", quantity: "", unit: "kg" };
    update((d) => ({ lines: [...d.lines, line] }));
  };
  const dupLine = (lineId: string) => {
    const copyId = newId();
    update((d) => {
      const i = d.lines.findIndex((l) => l.lineId === lineId);
      return i < 0 ? {} : { lines: [...d.lines.slice(0, i + 1), { ...d.lines[i], lineId: copyId }, ...d.lines.slice(i + 1)] };
    });
  };

  return (
    <Card title="Ingredients" actions={<Button onClick={addLine}><Plus className="h-4 w-4" />Add line</Button>}>
      {draft.lines.length === 0 ? (
        <p className="text-sm text-muted">No ingredients yet. Import a batch sheet or add a line.</p>
      ) : (
        <div tabIndex={0} role="region" aria-label="Ingredient table (scrolls sideways)" className="relative overflow-x-auto">
          <table className="w-full min-w-[600px] text-sm">
            <caption className="sr-only">Ingredient lines with quantity, weight, formula percentage and data source</caption>
            <thead>
              <tr className="text-left text-xs text-muted">
                <th scope="col" className="py-1 font-semibold">Ingredient</th>
                <th scope="col" className="py-1 font-semibold">Quantity</th>
                <th scope="col" className="py-1 font-semibold">Unit</th>
                <th scope="col" className="whitespace-nowrap py-1 text-right font-semibold">Weight · %</th>
                <th scope="col"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {draft.lines.map((l) => {
                const mass = lineMassG(l);
                return (
                  <Fragment key={l.lineId}>
                    <tr className="border-t border-line align-middle">
                      <td className="py-2 pr-2 align-top">
                        <Input aria-label="Ingredient name" title={l.name} className="w-full min-w-44" value={l.name} onChange={(e) => setLine(l.lineId, { name: e.target.value })} />
                        <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                          {statusBadge(l)}
                          {l.profile && <span className="max-w-56 truncate text-xs text-muted" title={l.profile.name}>{l.profile.name}</span>}
                        </div>
                      </td>
                      <td className="py-2 pr-2 align-top"><Input aria-label="Quantity" inputMode="decimal" className="w-20 text-right tabular-nums" value={l.quantity} onChange={(e) => setLine(l.lineId, { quantity: e.target.value })} /></td>
                      <td className="py-2 pr-2 align-top">
                        <Select aria-label="Unit" className="w-28" value={l.unit} onChange={(e) => setLine(l.lineId, { unit: e.target.value as Unit })}>
                          <option value="">Choose…</option>
                          {UNIT_OPTIONS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
                        </Select>
                      </td>
                      <td className="whitespace-nowrap py-2 pr-2 text-right align-top tabular-nums">
                        <div>{mass ? `${fmt(dec(mass).div(1000).toString(), 3)} kg` : <span className="text-xs text-warning">needs density</span>}</div>
                        <div className="text-xs text-muted">{comp.formulaPercent[l.lineId] ? `${fmt(comp.formulaPercent[l.lineId], 3)}%` : "—"}</div>
                      </td>
                      <td className="whitespace-nowrap py-2 text-right align-top">
                        <Button variant="ghost" size="sm" onClick={() => setOpen(open === l.lineId ? null : l.lineId)}>{l.profile ? "Data" : "Match"}</Button>
                        <Button variant="ghost" size="sm" aria-label={`Duplicate ${l.name || "line"}`} onClick={() => dupLine(l.lineId)}><Copy className="h-4 w-4" /></Button>
                        <Button variant="danger" size="sm" aria-label={`Delete ${l.name || "line"}`} onClick={() => removeLine(l.lineId)}><Trash2 className="h-4 w-4" /></Button>
                      </td>
                    </tr>
                    {open === l.lineId && (
                      <tr>
                        <td colSpan={5} className="bg-canvas p-3">
                          <MatchPanel
                            line={l}
                            library={library.items}
                            libraryError={library.error}
                            onLibraryChanged={library.reload}
                            onSet={(profile) => setLine(l.lineId, { profile })}
                            onClose={() => setOpen(null)}
                          />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <FindingList findings={comp.findings.filter((f) => f.lineId)} lines={draft.lines} />
    </Card>
  );
}
