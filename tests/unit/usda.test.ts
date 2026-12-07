import { describe, expect, it, vi } from "vitest";
import { normalizeUsdaFood } from "@/services/usda/mapping";
import { createUsdaClient, UsdaConfigError } from "@/services/usda/client";
import { MemoryCache } from "@/services/usda/cache";
import { fullDetailSugar, searchResultBranded } from "../fixtures/usda/foods";

describe("USDA normalization", () => {
  it("maps known nutrients, keeps missing ones unknown (never zero)", () => {
    const f = normalizeUsdaFood(fullDetailSugar);
    expect(f.basis).toEqual({ value: 100, unit: "g" });
    expect(f.nutrients.total_carbohydrate).toMatchObject({ amount: "100", status: "database_derived" });
    expect(f.nutrients.total_fat).toMatchObject({ amount: "0", status: "database_derived" });
    expect(f.nutrients.potassium).toMatchObject({ amount: null, status: "unknown" });
    expect(f.nutrients.added_sugars).toMatchObject({ amount: null, status: "unknown" });
    expect(f.unmapped.map((u) => u.number)).toEqual(["999"]);
  });
  it("converts micrograms and records the source", () => {
    const f = normalizeUsdaFood(fullDetailSugar);
    expect(f.nutrients.vitamin_d?.amount).toBe("0");
    expect(f.nutrients.sodium?.source).toBe("USDA FDC 900001 (SR Legacy)");
  });
  it("uses a per-100 mL basis for branded liquids and rejects incompatible units", () => {
    const f = normalizeUsdaFood(searchResultBranded);
    expect(f.basis).toEqual({ value: 100, unit: "mL" });
    expect(f.nutrients.added_sugars?.amount).toBe("11.2");
    expect(f.nutrients.iron?.status).toBe("unknown");
    expect(f.warnings.some((w) => w.includes("Iron"))).toBe(true);
  });
});

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

describe("USDA client", () => {
  it("reads the key from USDA_FDC_API_KEY or USDA_API_KEY", async () => {
    const ok = () => vi.fn<(url: string | URL | Request) => Promise<Response>>(async () => new Response(JSON.stringify({ foods: [] }), { status: 200 }));
    for (const name of ["USDA_FDC_API_KEY", "USDA_API_KEY"]) {
      vi.stubEnv("USDA_FDC_API_KEY", "");
      vi.stubEnv("USDA_API_KEY", "");
      vi.stubEnv(name, "key-from-" + name);
      const fetchImpl = ok();
      await createUsdaClient({ fetchImpl, cache: new MemoryCache() }).search("lemon");
      expect(String(fetchImpl.mock.calls[0][0])).toContain("api_key=key-from-" + name);
    }
    vi.unstubAllEnvs();
  });
  it("refuses to run without a server-side key", async () => {
    const c = createUsdaClient({ apiKey: "", fetchImpl: vi.fn() });
    await expect(c.food(1)).rejects.toBeInstanceOf(UsdaConfigError);
  });
  it("retries 429 with backoff, then caches", async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(json(429, {}, { "retry-after": "2" }))
      .mockResolvedValueOnce(json(503, {}))
      .mockResolvedValueOnce(json(200, fullDetailSugar));
    const sleep = vi.fn().mockResolvedValue(undefined);
    const c = createUsdaClient({ apiKey: "k", fetchImpl, sleep, cache: new MemoryCache(), baseDelayMs: 100 });
    const f = await c.food(900001);
    expect(f.fdcId).toBe(900001);
    expect(sleep.mock.calls.map((x) => x[0])).toEqual([2000, 200]);
    await c.food(900001);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(String(fetchImpl.mock.calls[0][0])).toContain("api_key=k");
  });
  it("does not retry client errors", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(json(404, {}));
    const c = createUsdaClient({ apiKey: "k", fetchImpl, sleep: vi.fn(), cache: new MemoryCache() });
    await expect(c.food(5)).rejects.toThrow(/404/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
