"use client";
import type { DraftRevision, FormulationDraft, IngredientProfile } from "./draft";

/** Browser client for the formulation and ingredient API. All data lives in the organization's database. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...init.headers }, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection.");
  }
  const body = await res.json().catch(() => null);
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  }
  if (!res.ok || !body?.ok) throw new ApiError(res.status, body?.error?.code ?? "ERROR", body?.error?.message ?? `Request failed (HTTP ${res.status}).`);
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });

export type Versioned = { draft: FormulationDraft; version: number };

export const listDrafts = async () => (await call<{ formulations: FormulationDraft[] }>("/api/formulations")).formulations;
export const createDraft = (d: FormulationDraft) => call<Versioned>("/api/formulations", json("POST", d));
export async function getDraft(id: string): Promise<Versioned | null> {
  try {
    return await call<Versioned>(`/api/formulations/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
export const saveDraft = (d: FormulationDraft, expectedVersion: number) =>
  call<{ version: number; updatedAt: string }>(`/api/formulations/${encodeURIComponent(d.id)}`, json("PUT", { draft: { ...d, history: [] }, expectedVersion }));
export const archiveDraft = (id: string) => call(`/api/formulations/${encodeURIComponent(id)}`, json("DELETE"));
export const restoreDraft = (id: string) => call(`/api/formulations/${encodeURIComponent(id)}/restore`, json("POST"));
export const duplicateDraft = (id: string) => call<Versioned>(`/api/formulations/${encodeURIComponent(id)}/duplicate`, json("POST"));
export const saveRevision = async (id: string, note: string) =>
  (await call<{ revision: DraftRevision }>(`/api/formulations/${encodeURIComponent(id)}/revisions`, json("POST", { note }))).revision;

export const listIngredients = async () => (await call<{ ingredients: IngredientProfile[] }>("/api/ingredients")).ingredients;
export const saveIngredient = async (p: IngredientProfile) => (await call<{ ingredient: IngredientProfile }>("/api/ingredients", json("POST", p))).ingredient;
export const deleteIngredient = (id: string) => call(`/api/ingredients/${encodeURIComponent(id)}`, json("DELETE"));

export async function logOut() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.assign("/login");
}
