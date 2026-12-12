"use client";
import type { DraftRevision, FormulationDraft, IngredientProfile, WorkingCopy } from "./draft";
import type { SheetGrid } from "../imports/batchSheet";
import type { UsdaFoodNormalized } from "@/services/usda/mapping";
import type { Access } from "@/lib/billing/access";

/** Browser client for the app's API. All data lives in the organization's database. */
export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

/** The server's own message when there is one, otherwise the given fallback. */
export const errorMessage = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/**
 * Every request goes through here: same-origin cookies, JSON errors turned into ApiError, and an
 * expired session sends the user to the login page.
 */
async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    // A JSON body is always a string here; FormData must keep the browser's own multipart header.
    const headers = typeof init.body === "string" ? { "content-type": "application/json", ...init.headers } : init.headers;
    res = await fetch(path, { ...init, headers, credentials: "same-origin" });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection.");
  }
  const body = await res.json().catch(() => null);
  if (res.status === 401 && typeof window !== "undefined") {
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  }
  // The free trial is over and there is no subscription: only the billing page works.
  if (res.status === 402 && typeof window !== "undefined" && window.location.pathname !== "/billing") {
    window.location.assign("/billing");
  }
  if (!res.ok || !body?.ok) throw new ApiError(res.status, body?.error?.code ?? "ERROR", body?.error?.message ?? `Request failed (HTTP ${res.status}).`);
  return body as T;
}

const json = (method: string, data?: unknown): RequestInit => ({ method, body: data === undefined ? undefined : JSON.stringify(data) });
const formulation = (id: string, rest = "") => `/api/formulations/${encodeURIComponent(id)}${rest}`;

export type Versioned = { draft: FormulationDraft; version: number };

/** Most recently updated first. Pass a limit when only the first few are shown. */
export const listDrafts = async (limit?: number) =>
  (await call<{ formulations: FormulationDraft[] }>(`/api/formulations${limit ? `?limit=${limit}` : ""}`)).formulations;
export const createDraft = (d: FormulationDraft) => call<Versioned>("/api/formulations", json("POST", d));
export async function getDraft(id: string): Promise<Versioned | null> {
  try {
    return await call<Versioned>(formulation(id));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}
export const saveDraft = (d: FormulationDraft, expectedVersion: number) =>
  call<{ version: number; updatedAt: string }>(formulation(d.id), json("PUT", { draft: { ...d, history: [] }, expectedVersion }));
export const archiveDraft = (id: string) => call(formulation(id), json("DELETE"));
export const restoreDraft = (id: string) => call(formulation(id, "/restore"), json("POST"));
export const duplicateDraft = (id: string) => call<Versioned>(formulation(id, "/duplicate"), json("POST"));
export const saveRevision = async (id: string, note: string) =>
  (await call<{ revision: DraftRevision }>(formulation(id, "/revisions"), json("POST", { note }))).revision;
/** The stored snapshot of one saved revision (loaded only when the user restores it). */
export const getRevisionSnapshot = async (id: string, revision: number) =>
  (await call<{ snapshot: WorkingCopy }>(formulation(id, `/revisions/${revision}`))).snapshot;

export const listIngredients = async () => (await call<{ ingredients: IngredientProfile[] }>("/api/ingredients")).ingredients;
export const saveIngredient = async (p: IngredientProfile) => (await call<{ ingredient: IngredientProfile }>("/api/ingredients", json("POST", p))).ingredient;
export const deleteIngredient = (id: string) => call(`/api/ingredients/${encodeURIComponent(id)}`, json("DELETE"));

export interface UsdaHit {
  fdcId: number;
  description: string;
  dataType: string;
  brandOwner?: string;
}
export const searchUsda = async (query: string, dataTypes: string[]) =>
  (await call<{ results: UsdaHit[] }>(`/api/ingredients/usda/search?q=${encodeURIComponent(query)}&types=${encodeURIComponent(dataTypes.join(","))}`)).results;
export const getUsdaFood = async (fdcId: number) => (await call<{ food: UsdaFoodNormalized }>(`/api/ingredients/usda/${fdcId}`)).food;

/** Whether the server can read PDFs with an AI service (it needs a key), and which service. */
export interface AiReader {
  available: boolean;
  provider: string;
}
export const getAiReader = async () => (await call<{ ai: AiReader }>("/api/imports/batch-sheet")).ai;

/**
 * Parses an uploaded batch sheet on the server. Nothing is stored. `notices` says how a PDF was
 * read. With `ai`, the server sends the PDF to its AI service instead of the built-in reader, so
 * only pass it after the user has agreed to that.
 */
export async function readBatchSheet(file: File, opts: { ai?: boolean } = {}): Promise<{ sheets: SheetGrid[]; notices: string[] }> {
  const body = new FormData();
  body.append("file", file);
  if (opts.ai) body.append("reader", "ai");
  const res = await call<{ sheets: SheetGrid[]; notices?: string[] }>("/api/imports/batch-sheet", { method: "POST", body });
  return { sheets: res.sheets, notices: res.notices ?? [] };
}

export interface Me {
  user: { email: string; name: string | null };
  organization: { name: string };
  role: string;
  billing: Access;
}
export const getMe = () => call<Me>("/api/auth/me");

export interface BillingInfo {
  configured: boolean;
  plan: { name: string; priceLabel: string; trialDays: number };
  access: Access;
  canManage: boolean;
  hasCustomer: boolean;
}
/** Pass the Checkout session id when the user is back from Stripe, or `refresh` to re-read Stripe now. */
export const getBilling = (opts: { sessionId?: string; refresh?: boolean } = {}) => {
  const q = new URLSearchParams();
  if (opts.sessionId) q.set("session_id", opts.sessionId);
  if (opts.refresh) q.set("refresh", "1");
  return call<BillingInfo>(`/api/billing${q.size ? `?${q}` : ""}`);
};
export const startCheckout = async () => (await call<{ url: string }>("/api/billing/checkout", json("POST"))).url;
export const openBillingPortal = async () => (await call<{ url: string }>("/api/billing/portal", json("POST"))).url;

export async function logOut() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.assign("/login");
}
