import { describe, expect, it } from "vitest";
import { calculateFormulation } from "@/lib/calculations/engine";
import { buildNutritionFacts, FDA_MANDATORY_ORDER } from "@/lib/regulatory/fda/nutritionFacts";
import { renderNutritionFactsSvg } from "@/lib/exports/nutritionFactsSvg";
import { lemonLimeIngredients } from "../fixtures/lemonLime";
import type { NutrientId } from "@/lib/nutrition/nutrients";

const IDS = FDA_MANDATORY_ORDER.filter((n) => n !== "energy") as NutrientId[];
const facts = (complete: boolean) =>
  buildNutritionFacts({
    calculation: calculateFormulation({ ingredients: lemonLimeIngredients(complete), finishedYield: { kind: "volume", value: 1000, unit: "L" } }, IDS),
    category: "sparkling", container: { value: "12", unit: "fl_oz_us", word: "can" }, energyMethod: "GENERAL_FACTORS_4_4_9",
  });
const textOf = (svg: string) => svg.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("Nutrition Facts SVG renderer", () => {
  const out = renderNutritionFactsSvg(facts(true), { widthIn: 2.5 });

  it("renders declared values in FDA order", () => {
    const t = textOf(out.svg);
    const order = ["Nutrition Facts", "1 serving per container", "Serving size", "1 can (355mL)", "Calories", "35", "% Daily Value*", "Total Fat 0g", "Saturated Fat 0g", "Trans Fat 0g", "Cholesterol 0mg", "Sodium 35mg", "2%", "Total Carbohydrate 9g", "3%", "Dietary Fiber 0g", "Total Sugars 9g", "Includes 9g Added Sugars", "18%", "Protein 0g", "Vitamin D 0mcg", "Calcium 0mg", "Iron 0mg", "Potassium 0mg", "The % Daily Value (DV)"];
    let pos = 0;
    for (const s of order) {
      const i = t.indexOf(s, pos);
      expect(i, `"${s}" after position ${pos}`).toBeGreaterThanOrEqual(0);
      pos = i + s.length;
    }
  });

  it("uses only black and white, never app branding", () => {
    const colors = new Set(out.svg.match(/#[0-9a-fA-F]{3,6}\b/g));
    expect([...colors].sort()).toEqual(["#000", "#fff"]);
    expect(out.svg).not.toMatch(/Fraunces|Inter|Oswald/);
  });

  it("carries physical dimensions in inches", () => {
    expect(out.svg).toMatch(/^<svg[^>]+width="2.5in"/);
    expect(out.widthPt).toBe(180);
    expect(out.errors).toEqual([]);
    expect(out.missingValues).toBe(false);
    expect(out.svg).not.toMatch(/DRAFT/);
  });

  it("is deterministic", () => {
    expect(renderNutritionFactsSvg(facts(true), { widthIn: 2.5 }).svg).toBe(out.svg);
  });

  it("shows ? for unknown values and adds a draft band outside the panel", () => {
    const d = renderNutritionFactsSvg(facts(false), { widthIn: 2.5 });
    expect(d.missingValues).toBe(true);
    expect(textOf(d.svg)).toMatch(/Total Fat \?/);
    expect(d.svg).toMatch(/DRAFT: MISSING VALUES SHOWN AS \?/);
    expect(d.heightPt).toBeGreaterThan(d.panelHeightPt);
  });

  it("rejects panels narrower than the minimum", () => {
    expect(renderNutritionFactsSvg(facts(true), { widthIn: 1.9 }).errors[0]).toMatch(/too narrow/);
  });
});

import { buildAuditReportHtml } from "@/lib/exports/auditReport";
import { computeDraft, emptyDraft } from "@/lib/formulation/draft";

describe("audit report", () => {
  it("documents inputs, contributions, rules and status", () => {
    const d = emptyDraft();
    d.productName = "Report <test>";
    d.finishedYield = { kind: "volume", value: "1000", unit: "L", finishedDensityGPerMl: "" };
    d.lines = [{ lineId: "x", name: "Sugar", quantity: "25", unit: "kg" }];
    const html = buildAuditReportHtml(d, computeDraft(d), new Date("2026-01-01T00:00:00Z"));
    expect(html).toContain("Report &lt;test&gt;");
    expect(html).toContain("DRAFT — unresolved blocking issues");
    expect(html).toContain("UNMATCHED");
    expect(html).toContain("fda-conventional-2026.11-draft.1");
    expect(html).toContain("INGREDIENT_UNMATCHED");
    expect(html).not.toMatch(/<script/i);
  });
});
