import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { rateLimit, rateLimitKeyCount } from "@/lib/server/rateLimit";
import { exportStatus, fileBase } from "@/lib/exports/status";
import { computeDraft } from "@/lib/formulation/draft";
import { sampleDraft } from "@/lib/formulation/sample";

function routeFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? routeFiles(full) : name === "route.ts" ? [full] : [];
  });
}

describe("API routes", () => {
  // `handle` is the one place that checks the request origin and formats errors, so a route that
  // skips it would lose both.
  it("wraps every exported handler in handle()", () => {
    const files = routeFiles(path.resolve(__dirname, "../../app/api"));
    expect(files.length).toBeGreaterThan(10);
    for (const file of files) {
      const handlers = readFileSync(file, "utf8").match(/^export (?:const|async function|function) (?:GET|POST|PUT|PATCH|DELETE)\b.*$/gm) ?? [];
      expect(handlers.length, file).toBeGreaterThan(0);
      for (const h of handlers) expect(h, file).toMatch(/^export const (?:GET|POST|PUT|PATCH|DELETE) = handle\(/);
    }
  });
});

describe("rate limiter", () => {
  afterEach(() => vi.useRealTimers());

  it("allows up to the limit per window and recovers afterwards", () => {
    vi.useFakeTimers();
    expect([1, 2, 3].map(() => rateLimit("t:limit", 2, 1000))).toEqual([true, true, false]);
    vi.advanceTimersByTime(1001);
    expect(rateLimit("t:limit", 2, 1000)).toBe(true);
  });

  it("drops expired windows instead of keeping every key forever", () => {
    vi.useFakeTimers();
    for (let i = 0; i < 6000; i++) rateLimit(`t:flood:${i}`, 5, 1000);
    expect(rateLimitKeyCount()).toBeGreaterThanOrEqual(6000);
    vi.advanceTimersByTime(1001);
    rateLimit("t:after", 5, 1000);
    expect(rateLimitKeyCount()).toBeLessThan(10);
  });
});

describe("export status", () => {
  const sample = sampleDraft();
  const comp = computeDraft(sample);

  it("marks sample projects as samples even when nothing blocks", () => {
    expect(comp.facts?.finalExportAllowed).toBe(true);
    expect(exportStatus(sample, comp)).toMatchObject({ final: false, suffix: "_SAMPLE" });
  });

  it("is final only when the panel passes and the artwork renders", () => {
    const real = { ...sample, isSample: false };
    expect(exportStatus(real, comp)).toEqual({ final: true, note: null, suffix: "", summary: "Passed all implemented checks" });
    expect(exportStatus(real, comp, ["Panel is too narrow."])).toMatchObject({ final: false, suffix: "_DRAFT" });
    expect(exportStatus(real, { facts: null })).toMatchObject({ final: false, suffix: "_DRAFT" });
    expect(exportStatus(real, computeDraft({ ...real, lines: [...real.lines, { lineId: "x", name: "Unmatched", quantity: "1", unit: "kg" }] }))).toMatchObject({ final: false, note: expect.stringContaining("DRAFT") });
  });

  it("builds a safe file name stem", () => {
    expect(fileBase({ productName: "Lemon & Lime: 12 oz!" })).toBe("Lemon_Lime_12_oz");
    expect(fileBase({ productName: "" })).toBe("formulation");
  });
});
