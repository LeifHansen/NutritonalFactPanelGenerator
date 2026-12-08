import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { extractLines, parseDelimitedText, proposeMapping, type SheetGrid } from "@/lib/imports/batchSheet";
import { PdfReadError, placeText, readPdf } from "@/lib/imports/pdf";
import { runsToGrid, type PdfTextRun } from "@/lib/imports/pdfTable";
import { validateUpload } from "@/lib/imports/upload";

/** A run in a 10 pt fixed-width font, so every character is 6 pt wide and positions are easy to state. */
const run = (text: string, x: number, y: number): PdfTextRun => ({ text, x, y, width: text.length * 6, height: 10, mono: true });
/** The same, placed so the text ends at `right` (a right-aligned cell). */
const runEndingAt = (text: string, right: number, y: number) => run(text, right - text.length * 6, y);

const fixture = async (name: string) => new Uint8Array(await readFile(path.join(__dirname, "../fixtures/pdf", name)));
const preview = (sheet: SheetGrid) => extractLines(sheet, proposeMapping(sheet.rows)!);
/** The sheet the Import stage opens first: the first one with a recognisable header row. */
const firstUsable = (sheets: SheetGrid[]) => sheets.find((s) => proposeMapping(s.rows) !== null)!;

describe("PDF table reconstruction", () => {
  it("lines cells up by position and keeps an optional column apart", () => {
    const grid = runsToGrid([
      run("Ingredient", 40, 100), run("Qty", 240, 100), run("Unit", 300, 100),
      run("Cane sugar", 40, 114), runEndingAt("95.00", 258, 114), run("kg", 300, 114),
      run("Citric acid", 40, 128), runEndingAt("2.25", 258, 128), run("kg", 300, 128), run("Food grade", 380, 128),
      run("Water", 40, 142), runEndingAt("850.00", 258, 142), run("kg", 300, 142),
    ]);
    expect(grid).toEqual([
      ["Ingredient", "Qty", "Unit", null],
      ["Cane sugar", "95.00", "kg", null],
      ["Citric acid", "2.25", "kg", "Food grade"],
      ["Water", "850.00", "kg", null],
    ]);
  });

  it("reads runs in any order and joins the pieces of one cell", () => {
    const grid = runsToGrid([
      run("kg", 300, 114), run("sugar", 68, 114), run("Cane", 40, 114), runEndingAt("95", 258, 114),
      run("Unit", 300, 100), run("Ingredient", 40, 100), run("Qty", 240, 100),
    ]);
    expect(grid).toEqual([["Ingredient", "Qty", "Unit"], ["Cane sugar", "95", "kg"]]);
  });

  // A sheet saved as PDF puts a right-aligned number a hair away from the left-aligned text in the
  // next column, and the PDF reader hands both over as one piece of text.
  const merged = (number: string, name: string, y: number) => run(`${number} ${name}`, 100 - number.length * 6, y);

  it("splits a number that runs into the text beside it when the header shows two columns", () => {
    const grid = runsToGrid([
      run("Item No", 40, 100), run("Ingredient", 106, 100), run("Qty", 300, 100),
      merged("1001", "Filtered water", 114), runEndingAt("850", 318, 114),
      merged("1002", "Cane sugar", 128), runEndingAt("95", 318, 128),
      merged("1003", "Citric acid", 142), runEndingAt("2", 318, 142),
    ]);
    expect(grid).toEqual([
      ["Item No", "Ingredient", "Qty"],
      ["1001", "Filtered water", "850"],
      ["1002", "Cane sugar", "95"],
      ["1003", "Citric acid", "2"],
    ]);
  });

  it("splits two merged rows when a separate cell on a nearby row marks the same edge", () => {
    const grid = runsToGrid([
      run("Item No", 40, 100), run("Ingredient", 106, 100), run("Qty", 300, 100),
      merged("1001", "Filtered water", 114), runEndingAt("850", 318, 114),
      merged("1002", "Cane sugar", 128), runEndingAt("95", 318, 128),
      run("Total", 106, 142), runEndingAt("945", 318, 142),
    ]);
    expect(grid.slice(1)).toEqual([["1001", "Filtered water", "850"], ["1002", "Cane sugar", "95"], [null, "Total", "945"]]);
  });

  it("keeps a name that ends in a number whole", () => {
    const grid = runsToGrid([
      run("Ingredient", 40, 100), run("Qty", 300, 100),
      run("Flavor 12", 40, 114), runEndingAt("850", 318, 114),
      run("Flavor 13", 40, 128), runEndingAt("95", 318, 128),
      run("Flavor 14", 40, 142), runEndingAt("2", 318, 142),
    ]);
    expect(grid.map((r) => r[0])).toEqual(["Ingredient", "Flavor 12", "Flavor 13", "Flavor 14"]);
  });

  it("never splits a number written with a space", () => {
    const grid = runsToGrid([
      run("Ingredient", 40, 100), run("Qty", 282, 100), run("Unit", 330, 100),
      run("Water", 40, 114), runEndingAt("1 250", 318, 114), run("kg", 330, 114),
      run("Sugar", 40, 128), runEndingAt("2 500", 318, 128), run("kg", 330, 128),
      run("Juice", 40, 142), runEndingAt("3 750", 318, 142), run("kg", 330, 142),
    ]);
    expect(grid.map((r) => r[1])).toEqual(["Qty", "1 250", "2 500", "3 750"]);
  });

  it("leaves a name that starts with a number alone when other names run across the gap", () => {
    const grid = runsToGrid([
      run("Code", 40, 100), run("Ingredient", 106, 100), run("Qty", 300, 100),
      run("A", 40, 114), run("5 fold orange oil", 106, 114), runEndingAt("1", 318, 114),
      run("B", 40, 128), run("2 fold lemon oil", 106, 128), runEndingAt("2", 318, 128),
      run("C", 40, 142), run("5 fold lime oil", 106, 142), runEndingAt("3", 318, 142),
      run("D", 40, 156), run("Cane sugar", 106, 156), runEndingAt("95", 318, 156),
    ]);
    expect(grid.map((r) => r[1])).toEqual(["Ingredient", "5 fold orange oil", "2 fold lemon oil", "5 fold lime oil", "Cane sugar"]);
  });

  it("puts a heading that sits apart from its cells in the same column", () => {
    // "Item No" is centred in a wide column whose numbers are right-aligned, so the two never overlap.
    const grid = runsToGrid([
      run("Item No", 40, 100), run("Ingredient", 206, 100), run("Qty", 400, 100), run("Notes", 460, 100),
      runEndingAt("1001", 200, 114), run("Filtered water", 206, 114), runEndingAt("850", 418, 114),
      runEndingAt("1002", 200, 128), run("Cane sugar", 206, 128), runEndingAt("95", 418, 128),
      runEndingAt("1003", 200, 142), run("Citric acid", 206, 142), runEndingAt("2", 418, 142),
    ]);
    expect(grid[0]).toEqual(["Item No", "Ingredient", "Qty", "Notes"]);
    expect(grid[1]).toEqual(["1001", "Filtered water", "850", null]);
  });

  it("drops ruled lines drawn with characters and text drawn twice", () => {
    const grid = runsToGrid([
      run("Ingredient", 40, 100), run("Qty", 300, 100),
      run("----------------------------------------", 40, 110),
      run("Cane sugar", 40, 124), run("Cane sugar", 40.3, 124), runEndingAt("95", 318, 124),
    ]);
    expect(grid).toEqual([["Ingredient", "Qty"], ["Cane sugar", "95"]]);
  });

  it("returns plain lines when the page has no table", () => {
    expect(runsToGrid([run("Mix well.", 40, 100), run("Hold cold.", 40, 114)])).toEqual([["Mix well."], ["Hold cold."]]);
    expect(runsToGrid([])).toEqual([]);
  });
});

describe("PDF text placement", () => {
  const upright = [1, 0, 0, -1, 0, 792];
  const item = (str: string, transform: number[]) => ({ str, transform, width: str.length * 6, height: 10 });

  it("measures down from the top of the page", () => {
    const { runs } = placeText([item("Top", [10, 0, 0, 10, 50, 700]), item("Lower", [10, 0, 0, 10, 50, 600])], upright);
    expect(runs.map((r) => [r.text, r.x, r.y, r.height])).toEqual([["Top", 50, 92, 10], ["Lower", 50, 192, 10]]);
  });

  it("turns a sideways table upright and leaves out text at another angle", () => {
    // Text reading upward on the page (rotated a quarter turn), in two lines, plus a diagonal watermark.
    const { runs, angledCharacters } = placeText(
      [
        item("First", [0, 10, -10, 0, 100, 50]),
        item("line", [0, 10, -10, 0, 100, 84]),
        item("Second", [0, 10, -10, 0, 114, 50]),
        item("SAMPLE", [7, 7, -7, 7, 300, 300]),
      ],
      upright,
    );
    expect(angledCharacters).toBe(6);
    const grid = runsToGrid(runs.map((r) => ({ ...r, mono: true })));
    expect(grid).toEqual([["First line"], ["Second"]]);
  });
});

describe("PDF batch sheets", () => {
  const sixIngredients = [
    ["Filtered water", "850", "kg"], ["Cane sugar", "95", "kg"], ["Lemon juice concentrate", "45.5", "kg"],
    ["Citric acid", "2.25", "kg"], ["Natural lemon lime flavor", "1150", "g"], ["Ascorbic acid", "350", "g"],
  ];

  // Each file comes from a different program; see tests/fixtures/pdf for how they are made.
  it.each([
    ["bordered-table.pdf", "a browser"],
    ["monospace-report.pdf", "a fixed-width report"],
    ["rotated-page.pdf", "a landscape page stored turned"],
    ["sideways-table.pdf", "a table printed sideways"],
    ["spreadsheet-export.pdf", "a spreadsheet"],
  ])("reads the ingredient table from %s (%s)", async (file) => {
    const { sheets } = await readPdf(await fixture(file));
    const p = preview(firstUsable(sheets));
    expect(p.lines.slice(0, 6).map((l) => [l.name, l.quantity, l.unit])).toEqual(sixIngredients);
    expect(p.lines.slice(0, 6).map((l) => l.sku)).toEqual(["1001", "1002", "1003", "1004", "1005", "1006"]);
    expect(p.lines.slice(0, 6).flatMap((l) => l.issues)).toEqual([]);
    expect(p.declaredTotals.map((t) => [t.label, t.quantity, t.unit])).toEqual([["Total", "994.25", "kg"]]);
    expect(p.findings.filter((f) => /add up to/.test(f.message))).toEqual([]);
    expect(p.findings[0]).toMatchObject({ severity: "warning", message: expect.stringContaining("read from a PDF") });
  });

  it("reads the product name and batch yield written above the table", async () => {
    const { sheets, notices } = await readPdf(await fixture("bordered-table.pdf"));
    expect(notices).toEqual([]);
    expect(sheets.map((s) => [s.name, s.origin])).toEqual([["Page 1", "pdf"]]);
    expect(preview(sheets[0]).metadata).toEqual({ productName: "Test Lemon Lime Soda", batchYield: { value: "1000", unit: "L" } });
  });

  it("reads a table with no borders, a unit in the heading and a percentage column", async () => {
    const { sheets } = await readPdf(await fixture("plain-table.pdf"));
    const p = preview(sheets[0]);
    expect(p.mapping.columns).toEqual(["ingredient", "quantity", "percent"]);
    expect(p.lines.map((l) => [l.name, l.quantity, l.unit, l.percent])).toEqual([
      ["Filtered water", "850", "kg", "85.49"], ["Cane sugar", "95", "kg", "9.55"], ["Lemon juice concentrate", "45.5", "kg", "4.58"],
      ["Citric acid", "2.25", "kg", "0.23"], ["Natural lemon lime flavor", "1.15", "kg", "0.12"], ["Ascorbic acid", "0.35", "kg", "0.04"],
    ]);
    expect(p.findings.filter((f) => f.severity === "blocking")).toEqual([]);
  });

  it("separates the columns of a formatted spreadsheet whose cells run together", async () => {
    const { sheets } = await readPdf(await fixture("styled-spreadsheet.pdf"));
    const p = preview(sheets[0]);
    expect(p.mapping.columns).toEqual(["sku", "ingredient", "quantity", "unit", "percent", "notes"]);
    expect(p.lines.map((l) => [l.sku, l.name, l.quantity, l.unit, l.percent, l.notes])).toEqual([
      ["1001", "Filtered water", "850", "kg", "85.49", undefined],
      ["1002", "Cane sugar", "95", "kg", "9.55", "Granulated"],
      ["1003", "Lemon juice concentrate", "45.5", "kg", "4.58", "65 Brix"],
      ["1004", "Citric acid", "2.25", "kg", "0.23", undefined],
      ["1005", "Natural lemon lime flavor", "1.15", "kg", "0.12", "Lot on receiving"],
      ["1006", "Ascorbic acid", "0.35", "kg", "0.04", undefined],
    ]);
    expect(p.findings.filter((f) => f.severity === "blocking")).toEqual([]);
  });

  it("joins a table that continues on a second page and skips the repeated headings", async () => {
    const { sheets } = await readPdf(await fixture("two-pages.pdf"));
    expect(sheets.map((s) => s.name)).toEqual(["All pages", "Page 1", "Page 2"]);
    const p = preview(sheets[0]);
    expect(p.lines).toHaveLength(58);
    expect([p.lines[0].name, p.lines[57].name, p.lines[57].sku, p.lines[57].quantity]).toEqual(["Test ingredient 01", "Test ingredient 58", "2058", "38.5"]);
    expect(p.findings.some((f) => f.severity === "info" && /repeats the column headings/.test(f.message))).toBe(true);
    expect(p.findings.filter((f) => f.severity === "blocking")).toEqual([]);
  });

  it("brings a wrapped name in as a flagged row instead of guessing where it belongs", async () => {
    const { sheets } = await readPdf(await fixture("wrapped-cells.pdf"));
    const p = preview(sheets[0]);
    expect(p.lines.map((l) => [l.name, l.quantity])).toEqual([
      ["Filtered water", "850"],
      ["Organic cane sugar, granulated, bulk", "95"],
      ["tote from the test supplier warehouse", null],
      ["Lemon juice concentrate", "45.5"],
      ["Citric acid", "2.25"],
    ]);
    expect(p.lines[2].issues).toContain("Missing quantity.");
    // The second line of a wrapped note has no ingredient or quantity, so it is listed, not imported.
    expect(p.findings.some((f) => f.severity === "info" && /text outside the table/.test(f.message))).toBe(true);
  });

  it("reads a word-processor table and leaves the sentence under it out", async () => {
    const { sheets } = await readPdf(await fixture("word-table.pdf"));
    const p = preview(sheets[0]);
    expect(p.mapping.columns).toEqual(["sku", "ingredient", "quantity", "unit", "notes"]);
    expect(p.lines.filter((l) => l.quantity !== null).map((l) => [l.sku, l.quantity, l.unit])).toEqual([
      ["1001", "850", "kg"], ["1002", "95", "kg"], ["1003", "45.5", "kg"], ["1004", "2.25", "kg"], ["1005", "1150", "g"], ["1006", "350", "g"],
    ]);
    expect(p.lines.map((l) => l.name).join(" ")).not.toMatch(/Mix in the order/);
  });

  it("says so when text is left out or comes from OCR", async () => {
    const sideways = await readPdf(await fixture("sideways-table.pdf"));
    expect(sideways.notices).toEqual([expect.stringMatching(/^Page 1: text that runs at an angle/)]);
    const ocr = await readPdf(await fixture("ocr-layer.pdf"));
    expect(ocr.notices).toEqual([expect.stringMatching(/OCR layer over a scan/)]);
    expect(preview(ocr.sheets[0]).lines).toHaveLength(6);
  });

  it("refuses files it cannot read, with a reason the user can act on", async () => {
    await expect(readPdf(await fixture("no-text.pdf"))).rejects.toThrow(/no text that can be read/);
    await expect(readPdf(await fixture("password-protected.pdf"))).rejects.toThrow(/password-protected/);
    await expect(readPdf(new TextEncoder().encode("%PDF-1.7\nnot really a pdf"))).rejects.toThrow(/could not be read as a PDF/);
    await expect(readPdf(await fixture("no-text.pdf"))).rejects.toBeInstanceOf(PdfReadError);
  });

  it("accepts .pdf uploads by signature", async () => {
    expect(validateUpload("sheet.pdf", await fixture("plain-table.pdf"))).toEqual({ kind: "pdf" });
    expect(validateUpload("SHEET.PDF", new TextEncoder().encode("%PDF-1.4"))).toEqual({ kind: "pdf" });
    expect(validateUpload("sheet.pdf", new Uint8Array([0x50, 0x4b, 3, 4]))).toEqual({ error: "This .pdf file is not a valid PDF." });
    expect(validateUpload("big.pdf", new Uint8Array(4 * 1024 * 1024 + 1))).toEqual({ error: "File is larger than 4 MB." });
  });
});

describe("batch sheet import rules added with PDF support", () => {
  it("skips a heading row that is repeated further down, for any kind of file", () => {
    const sheet = parseDelimitedText("Ingredient,Qty,Unit\nSugar,10,kg\nIngredient,Qty,Unit\nAcid,2,kg\n");
    const p = preview(sheet);
    expect(p.lines.map((l) => l.name)).toEqual(["Sugar", "Acid"]);
    expect(p.findings).toEqual([{ severity: "info", row: 2, message: "Row 3 repeats the column headings and was left out." }]);
  });

  it("treats a column of units with no heading as the unit column", () => {
    const sheet = parseDelimitedText("Ingredient,Qty,\nSugar,10,kg\nAcid,500,g\nWater,85,L\n");
    const p = preview(sheet);
    expect(p.mapping.columns).toEqual(["ingredient", "quantity", "unit"]);
    expect(p.lines.map((l) => [l.quantity, l.unit])).toEqual([["10", "kg"], ["500", "g"], ["85", "L"]]);
    // A headed column is never reinterpreted, and neither is a column of other text.
    expect(proposeMapping(parseDelimitedText("Ingredient,Qty,Lot\nSugar,10,kg\nAcid,5,g\n").rows)!.columns).toEqual(["ingredient", "quantity", "ignore"]);
    expect(proposeMapping(parseDelimitedText("Ingredient,Qty,\nSugar,10,A12\nAcid,5,B7\n").rows)!.columns).toEqual(["ingredient", "quantity", "ignore"]);
  });

  it("keeps rows without a name or quantity out of a PDF import only", () => {
    const rows = [["Ingredient", "Qty", "Unit"], ["Sugar", "10", "kg"], [null, null, "Checked by: Test Reviewer"], ["Page 1 of 2", null, null], ["Acid", null, "kg"]];
    const fromPdf = preview({ name: "Page 1", rows, formulaCells: [], origin: "pdf" });
    expect(fromPdf.lines.map((l) => l.name)).toEqual(["Sugar", "Acid"]);
    expect(fromPdf.findings.map((f) => f.message)).toContain("Rows 3 and 4 have no ingredient or quantity (text outside the table, such as a footer) and were left out.");
    expect(fromPdf.lines[1].issues).toContain("Missing quantity.");
    const fromSheet = preview({ name: "Sheet 1", rows, formulaCells: [] });
    expect(fromSheet.lines).toHaveLength(4);
    expect(fromSheet.findings.some((f) => /read from a PDF/.test(f.message))).toBe(false);
  });
});
