import "server-only";
import { normalizeUsdaFood, UsdaFoodNormalized } from "./mapping";
import { MemoryCache, TtlCache } from "./cache";

/**
 * Server-only USDA FoodData Central client.
 * - API key read from USDA_FDC_API_KEY (USDA_API_KEY is accepted too); never sent to the browser.
 * - Retries 429 and 5xx with exponential backoff, honouring Retry-After.
 * - Responses cached locally (default 30 days for food details, 1 day for searches).
 * Docs: https://fdc.nal.usda.gov/api-guide/
 */
export const USDA_BASE_URL = "https://api.nal.usda.gov/fdc/v1";

export class UsdaConfigError extends Error {}
export class UsdaRequestError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface UsdaClientOptions {
  apiKey?: string;
  fetchImpl?: typeof fetch;
  cache?: TtlCache;
  maxRetries?: number;
  baseDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

export interface UsdaSearchHit {
  fdcId: number;
  description: string;
  dataType: string;
  brandOwner?: string;
  publishedDate?: string;
}

const DAY = 24 * 60 * 60 * 1000;
const sharedCache = new MemoryCache(2000);

export function createUsdaClient(opts: UsdaClientOptions = {}) {
  const apiKey = opts.apiKey ?? (process.env.USDA_FDC_API_KEY || process.env.USDA_API_KEY);
  const doFetch = opts.fetchImpl ?? fetch;
  const cache = opts.cache ?? sharedCache;
  const maxRetries = opts.maxRetries ?? 4;
  const baseDelay = opts.baseDelayMs ?? 500;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  async function request(path: string, params: Record<string, string>): Promise<unknown> {
    if (!apiKey) throw new UsdaConfigError("USDA_FDC_API_KEY is not set. Get a free key at https://fdc.nal.usda.gov/api-key-signup and add it to the server environment.");
    const url = new URL(USDA_BASE_URL + path);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set("api_key", apiKey);
    for (let attempt = 0; ; attempt++) {
      const res = await doFetch(url.toString(), { headers: { accept: "application/json" } });
      if (res.ok) return res.json();
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable || attempt >= maxRetries) {
        throw new UsdaRequestError(`USDA request failed with HTTP ${res.status}.`, res.status);
      }
      const retryAfter = Number(res.headers.get("retry-after"));
      const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : baseDelay * 2 ** attempt;
      await sleep(delay);
    }
  }

  return {
    async search(query: string, dataTypes: string[] = ["Foundation", "SR Legacy"], pageSize = 15): Promise<UsdaSearchHit[]> {
      const q = query.trim().slice(0, 200);
      if (!q) return [];
      const key = `search:${dataTypes.join(",")}:${pageSize}:${q.toLowerCase()}`;
      const hit = cache.get<UsdaSearchHit[]>(key);
      if (hit) return hit;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const body = (await request("/foods/search", { query: q, dataType: dataTypes.join(","), pageSize: String(pageSize) })) as any;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const results: UsdaSearchHit[] = (body?.foods ?? []).map((f: any) => ({ fdcId: f.fdcId, description: f.description, dataType: f.dataType, brandOwner: f.brandOwner, publishedDate: f.publishedDate }));
      cache.set(key, results, DAY);
      return results;
    },
    async food(fdcId: number): Promise<UsdaFoodNormalized> {
      if (!Number.isInteger(fdcId) || fdcId <= 0) throw new UsdaRequestError("Invalid FDC ID.", 400);
      const key = `food:${fdcId}`;
      const hit = cache.get<UsdaFoodNormalized>(key);
      if (hit) return hit;
      const body = await request(`/food/${fdcId}`, { format: "full" });
      const food = normalizeUsdaFood(body);
      cache.set(key, food, 30 * DAY);
      return food;
    },
  };
}
