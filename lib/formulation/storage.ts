"use client";
import { FormulationDraft, IngredientProfile } from "./draft";

/**
 * Browser storage for drafts and the ingredient library until accounts and the database layer
 * land. Data never leaves this browser. Every access is wrapped so private windows still work.
 */
const DRAFTS = "bls.drafts.v1";
const LIBRARY = "bls.ingredients.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable or full */
  }
}

export const listDrafts = (): FormulationDraft[] =>
  Object.values(read<Record<string, FormulationDraft>>(DRAFTS, {})).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
export const getDraft = (id: string): FormulationDraft | undefined => read<Record<string, FormulationDraft>>(DRAFTS, {})[id];
export function saveDraft(d: FormulationDraft) {
  const all = read<Record<string, FormulationDraft>>(DRAFTS, {});
  all[d.id] = { ...d, updatedAt: new Date().toISOString() };
  write(DRAFTS, all);
}
export function deleteDraft(id: string) {
  const all = read<Record<string, FormulationDraft>>(DRAFTS, {});
  delete all[id];
  write(DRAFTS, all);
}

export const listIngredients = (): IngredientProfile[] =>
  Object.values(read<Record<string, IngredientProfile>>(LIBRARY, {})).sort((a, b) => a.name.localeCompare(b.name));
/** Saving an existing ingredient creates a new revision; drafts keep their own snapshot. */
export function saveIngredient(p: IngredientProfile): IngredientProfile {
  const all = read<Record<string, IngredientProfile>>(LIBRARY, {});
  const prev = all[p.id];
  const next = { ...p, revision: prev ? prev.revision + 1 : p.revision || 1, updatedAt: new Date().toISOString() };
  all[p.id] = next;
  write(LIBRARY, all);
  return next;
}
export function deleteIngredient(id: string) {
  const all = read<Record<string, IngredientProfile>>(LIBRARY, {});
  delete all[id];
  write(LIBRARY, all);
}
