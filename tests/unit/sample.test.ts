import { describe, expect, it } from "vitest";
import { computeDraft } from "@/lib/formulation/draft";
import { SAMPLE_NOTE, sampleDraft } from "@/lib/formulation/sample";

describe("fictional sample project", () => {
  const d = sampleDraft();
  const c = computeDraft(d);

  it("is clearly marked as sample data everywhere", () => {
    expect(d.isSample).toBe(true);
    expect(d.productName).toMatch(/sample/i);
    expect(d.brand).toMatch(/fictional/i);
    for (const l of d.lines) {
      expect(l.profile?.name).toMatch(/\(sample\)$/);
      expect(l.profile?.sourceNote).toBe(SAMPLE_NOTE);
    }
  });

  it("runs through the real engine with complete data and no blocking findings", () => {
    expect(c.coverage).toEqual({ complete: 6, total: 6 });
    expect(c.findings.filter((f) => f.severity === "blocking")).toEqual([]);
    expect(c.facts?.servingSizeText).toBe("1 can (355 mL)");
  });

  it("is internally consistent: the only warnings are rules still awaiting regulatory verification", () => {
    const warnings = c.findings.filter((f) => f.severity === "warning");
    expect(warnings.length).toBeGreaterThan(0);
    for (const w of warnings) expect(w.message).toMatch(/must be verified against current 21 CFR 101\.9/);
  });
});
