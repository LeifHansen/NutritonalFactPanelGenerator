import { describe, expect, it } from "vitest";
import { determineServingSize, formatServingsPerContainer, householdMeasure } from "@/lib/regulatory/fda/serving";
import { calculateDailyValue } from "@/lib/regulatory/fda/dailyValues";

describe("serving size, 21 CFR 101.9(b)", () => {
  it("12 fl oz can with 360 mL RACC is a single serving", () => {
    const s = determineServingSize({ value: 12, unit: "fl_oz_us" }, 360);
    expect(s.kind).toBe("single_serving");
  });
  it("20 fl oz bottle (≈164% RACC) is a single serving", () => {
    expect(determineServingSize({ value: 20, unit: "fl_oz_us" }, 360).kind).toBe("single_serving");
  });
  it("just under, at and above 200% / 300% of RACC", () => {
    expect(determineServingSize({ value: "719.99", unit: "mL" }, 360).kind).toBe("single_serving");
    expect(determineServingSize({ value: 720, unit: "mL" }, 360).kind).toBe("dual_column_required");
    expect(determineServingSize({ value: 1080, unit: "mL" }, 360).kind).toBe("dual_column_required");
    expect(determineServingSize({ value: "1080.01", unit: "mL" }, 360).kind).toBe("multi_serving");
  });
  it("2 L bottle (5.56 servings, above 5) rounds to about 6", () => {
    const s = determineServingSize({ value: 2, unit: "L" }, 360);
    expect(s.kind).toBe("multi_serving");
    if (s.kind === "multi_serving") expect(s.servingsDisplay).toBe("about 6");
  });
  it("servings per container rounding (b)(8)", () => {
    expect(formatServingsPerContainer("4")).toBe("4");
    expect(formatServingsPerContainer("4.2")).toBe("about 4");
    expect(formatServingsPerContainer("4.3")).toBe("about 4.5");
    expect(formatServingsPerContainer("6.4")).toBe("about 6");
  });
  it("household measure uses 1 fl oz = 30 mL", () => {
    expect(householdMeasure(360)).toBe("12 fl oz (360 mL)");
    expect(householdMeasure(240)).toBe("8 fl oz (240 mL)");
    expect(householdMeasure("354.88", "can")).toBe("1 can (355 mL)");
  });
});

describe("Daily Values", () => {
  it("sodium 230 mg = 10%", () => expect(calculateDailyValue("sodium", 230)!.declared.toString()).toBe("10"));
  it("added sugars 25 g = 50%", () => expect(calculateDailyValue("added_sugars", 25)!.declared.toString()).toBe("50"));
  it("total sugars and protein have no automatic %DV", () => {
    expect(calculateDailyValue("total_sugars", 10)).toBeNull();
    expect(calculateDailyValue("protein", 10)).toBeNull();
  });
  it("calcium 26 mg = 2%", () => expect(calculateDailyValue("calcium", 26)!.declared.toString()).toBe("2"));
});
