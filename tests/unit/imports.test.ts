import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { detectHeaderRow, extractLines, parseDelimitedText, proposeMapping, sanitizeCsvCell, scalePercentLines, SheetGrid } from "@/lib/imports/batchSheet";
import { validateUpload } from "@/lib/imports/upload";
import { readXlsx } from "@/lib/imports/xlsx";

const preview = (sheet: SheetGrid) => extractLines(sheet, proposeMapping(sheet.rows)!);

describe("batch sheet import (CSV)", () => {
  const csv = `Product: Lemon Lime Sparkling Water (SYNTHETIC)
Finished batch volume: "1,000 L"

Ingredient,Quantity,Unit
Filtered water,950,L
Cane sugar,25,kg
Citric acid,1.25,kg
Natural lemon flavor,0.75,kg
Natural lime flavor,0.50,kg
Sodium citrate,0.35,kg
`;
  it("finds the header at an arbitrary row and reads metadata", () => {
    const sheet = parseDelimitedText(csv);
    expect(detectHeaderRow(sheet.rows)).toBe(3);
    const p = preview(sheet);
    expect(p.metadata.productName).toBe("Lemon Lime Sparkling Water (SYNTHETIC)");
    expect(p.metadata.batchYield).toEqual({ value: "1000", unit: "L" });
    expect(p.lines.map((l) => [l.name, l.quantity, l.unit])).toEqual([
      ["Filtered water", "950", "L"], ["Cane sugar", "25", "kg"], ["Citric acid", "1.25", "kg"],
      ["Natural lemon flavor", "0.75", "kg"], ["Natural lime flavor", "0.5", "kg"], ["Sodium citrate", "0.35", "kg"],
    ]);
    expect(p.findings.filter((f) => f.severity === "blocking")).toEqual([]);
  });

  it("uses units in headers, skips blank rows, and flags wrong subtotals", () => {
    const sheet = parseDelimitedText(`Raw Material,Weight (lbs),Notes
Sugar,100,
,,
Salt,2,
Subtotal,110,
`);
    const p = preview(sheet);
    expect(p.lines).toHaveLength(2);
    expect(p.lines[0].unit).toBe("lb");
    expect(p.findings.some((f) => f.severity === "warning" && /add up to 102/.test(f.message))).toBe(true);
  });

  it("accepts a matching total within tolerance", () => {
    const p = preview(parseDelimitedText("Ingredient,Qty,Unit\nA,1,kg\nB,500,g\nTotal,1.5,kg\n"));
    expect(p.findings.some((f) => f.severity === "warning")).toBe(false);
  });

  it("refuses bare oz, and flags missing names and quantities", () => {
    const p = preview(parseDelimitedText("Ingredient,Qty,Unit\nFlavor,4,oz\n,3,kg\nAcid,,kg\n"));
    expect(p.lines[0].unit).toBeNull();
    expect(p.lines[0].issues[0]).toMatch(/weight or fluid/);
    expect(p.lines[1].issues).toContain("Missing ingredient name.");
    expect(p.lines[2].issues).toContain("Missing quantity.");
  });

  it("handles quantity cells with embedded units and duplicates", () => {
    const p = preview(parseDelimitedText("Component,Amount\nSugar,25 kg\nSugar,\"1,000 g\"\n"));
    expect(p.lines.map((l) => [l.quantity, l.unit])).toEqual([["25", "kg"], ["1000", "g"]]);
    expect(p.findings.some((f) => /appears 2 times/.test(f.message))).toBe(true);
  });

  it("supports percentage formulas scaled by batch weight", () => {
    const p = preview(parseDelimitedText("Ingredient,Formula %\nWater,90\nSugar,9.5\nAcid,0.5\n"));
    expect(p.findings.some((f) => /add up to/.test(f.message))).toBe(false);
    const scaled = scalePercentLines(p.lines, { value: "1000", unit: "kg" });
    expect(scaled.map((l) => l.quantity)).toEqual(["900", "95", "5"]);
    expect(() => scalePercentLines(p.lines, { value: "1000", unit: "L" })).toThrow(/mass/);
  });

  it("flags percentages that do not add to 100", () => {
    const p = preview(parseDelimitedText("Ingredient,%\nWater,90\nSugar,9\n"));
    expect(p.findings.some((f) => /add up to 99%/.test(f.message))).toBe(true);
  });

  it("returns no mapping when there is no ingredient column", () => {
    expect(proposeMapping(parseDelimitedText("a,b\n1,2\n").rows)).toBeNull();
  });

  it("escapes formula injection in exported cells", () => {
    expect(sanitizeCsvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(sanitizeCsvCell("+1")).toBe("'+1");
    expect(sanitizeCsvCell("Cane sugar")).toBe("Cane sugar");
  });
});

async function workbook(build: (wb: ExcelJS.Workbook) => void): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  build(wb);
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer).buffer;
}

describe("batch sheet import (XLSX)", () => {
  it("reads multiple sheets, merged title cells and cached formula results", async () => {
    const data = await workbook((wb) => {
      wb.addWorksheet("Notes").addRow(["nothing here"]);
      const ws = wb.addWorksheet("Batch");
      ws.addRow(["Product: Test Soda (SYNTHETIC)"]);
      ws.mergeCells("A1:C1");
      ws.addRow([]);
      ws.addRow(["Ingredient", "Qty", "UOM"]);
      ws.addRow(["Sugar", 10, "kg"]);
      ws.addRow(["Acid", 2, "kg"]);
      ws.addRow(["Total", { formula: "SUM(B4:B5)", result: 13 }, "kg"]);
    });
    const sheets = await readXlsx(data);
    expect(sheets.map((s) => s.name)).toEqual(["Notes", "Batch"]);
    const batch = sheets[1];
    expect(batch.rows[0][2]).toBe("Product: Test Soda (SYNTHETIC)");
    expect(batch.formulaCells).toEqual([{ row: 5, col: 1 }]);
    const p = preview(batch);
    expect(p.lines.map((l) => l.name)).toEqual(["Sugar", "Acid"]);
    expect(p.findings.some((f) => /add up to 12/.test(f.message))).toBe(true);
  });

  it("validates uploads by signature and type", () => {
    expect(validateUpload("a.xlsx", new Uint8Array([0x50, 0x4b, 3, 4]))).toEqual({ kind: "xlsx" });
    expect(validateUpload("a.xlsx", new Uint8Array([1, 2, 3]))).toHaveProperty("error");
    expect(validateUpload("a.xlsm", new Uint8Array([0x50, 0x4b]))).toHaveProperty("error");
    expect(validateUpload("a.csv", new Uint8Array([65, 0, 66]))).toHaveProperty("error");
    expect(validateUpload("a.exe", new Uint8Array([1]))).toHaveProperty("error");
  });
});
