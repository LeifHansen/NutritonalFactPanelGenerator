import { describe, expect, it } from "vitest";
import { roundDeclaredNutrient as r, roundPercentDvVitaminMineral, roundPercentDvMacro } from "@/lib/regulatory/fda/rounding";

const d = (nid: Parameters<typeof r>[0], v: string) => r(nid, v).display;

describe("FDA rounding, 21 CFR 101.9(c) — below, at, and above every threshold", () => {
  it("calories (c)(1)", () => {
    expect(d("energy", "4.99")).toBe("0");
    expect(d("energy", "5")).toBe("5");
    expect(d("energy", "7.49")).toBe("5");
    expect(d("energy", "7.5")).toBe("10");
    expect(d("energy", "50")).toBe("50");
    expect(d("energy", "50.01")).toBe("50");
    expect(d("energy", "54.99")).toBe("50");
    expect(d("energy", "55")).toBe("60");
    expect(d("energy", "143")).toBe("140");
  });
  it("fats (c)(2)", () => {
    for (const nid of ["total_fat", "saturated_fat", "trans_fat"] as const) {
      expect(d(nid, "0.49")).toBe("0");
      expect(d(nid, "0.5")).toBe("0.5");
      expect(d(nid, "0.74")).toBe("0.5");
      expect(d(nid, "0.75")).toBe("1");
      expect(d(nid, "4.74")).toBe("4.5");
      expect(d(nid, "4.99")).toBe("5");
      expect(d(nid, "5")).toBe("5");
      expect(d(nid, "5.49")).toBe("5");
      expect(d(nid, "5.5")).toBe("6");
    }
  });
  it("cholesterol (c)(3)", () => {
    expect(d("cholesterol", "1.99")).toBe("0");
    expect(d("cholesterol", "2")).toBe("less than 5");
    expect(d("cholesterol", "5")).toBe("less than 5");
    expect(d("cholesterol", "5.01")).toBe("5");
    expect(d("cholesterol", "7.5")).toBe("10");
  });
  it("sodium (c)(4)", () => {
    expect(d("sodium", "4.99")).toBe("0");
    expect(d("sodium", "5")).toBe("5");
    expect(d("sodium", "7.49")).toBe("5");
    expect(d("sodium", "7.5")).toBe("10");
    expect(d("sodium", "140")).toBe("140");
    expect(d("sodium", "140.01")).toBe("140");
    expect(d("sodium", "144.99")).toBe("140");
    expect(d("sodium", "145")).toBe("150");
  });
  it("carbohydrate, fiber, sugars, added sugars (c)(6) and protein (c)(7)", () => {
    for (const nid of ["total_carbohydrate", "dietary_fiber", "total_sugars", "added_sugars", "protein"] as const) {
      expect(d(nid, "0.49")).toBe("0");
      expect(d(nid, "0.5")).toBe("less than 1");
      expect(d(nid, "0.99")).toBe("less than 1");
      expect(d(nid, "1")).toBe("1");
      expect(d(nid, "1.49")).toBe("1");
      expect(d(nid, "1.5")).toBe("2");
    }
  });
  it("vitamin/mineral absolute amounts (c)(8)", () => {
    expect(d("vitamin_d", "0.04")).toBe("0");
    expect(d("vitamin_d", "0.05")).toBe("0.1");
    expect(d("calcium", "14.99")).toBe("10");
    expect(d("calcium", "15")).toBe("20");
    expect(d("iron", "0.25")).toBe("0.3");
    expect(d("potassium", "104")).toBe("100");
    expect(r("potassium", "104").reviewStatus).toBe("needs_verification");
  });
  it("%DV vitamins and minerals (c)(8)(iii)", () => {
    const p = (v: string) => roundPercentDvVitaminMineral(v).toString();
    expect(p("1.99")).toBe("0");
    expect(p("2")).toBe("2");
    expect(p("2.99")).toBe("2");
    expect(p("3")).toBe("4");
    expect(p("10")).toBe("10");
    expect(p("10.01")).toBe("10");
    expect(p("12.5")).toBe("15");
    expect(p("50")).toBe("50");
    expect(p("54.99")).toBe("50");
    expect(p("55")).toBe("60");
  });
  it("%DV macronutrients nearest 1%", () => {
    expect(roundPercentDvMacro("4.49").toString()).toBe("4");
    expect(roundPercentDvMacro("4.5").toString()).toBe("5");
  });
  it("records rule id and citation", () => {
    const x = r("sodium", "200");
    expect(x.ruleId).toBe("FDA.ROUND.SODIUM.GT140");
    expect(x.source).toBe("21CFR101.9");
    expect(x.paragraph).toBe("(c)(4)");
  });
});
