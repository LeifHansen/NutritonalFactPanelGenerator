// Regenerates the PDF fixtures in this folder: `node tests/fixtures/pdf/make-fixtures.mjs`.
// Everything in them is synthetic test data. The PDFs come from Chromium's print-to-PDF, so they
// look like what a browser, Google Sheets or a web-based ERP produces. `make_fixtures.py` in this
// folder writes the fixtures that come from other programs.
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const rows = [
  ["1001", "Filtered water", "850.00", "kg", ""],
  ["1002", "Cane sugar", "95.00", "kg", "Granulated"],
  ["1003", "Lemon juice concentrate", "45.50", "kg", "65 Brix"],
  ["1004", "Citric acid", "2.250", "kg", ""],
  ["1005", "Natural lemon lime flavor", "1,150", "g", "Lot on receiving"],
  ["1006", "Ascorbic acid", "350", "g", ""],
  ["", "Total", "994.25", "kg", ""],
];

const css = `
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11pt; margin: 0; }
  h1 { font-size: 16pt; margin: 0 0 4pt; }
  p { margin: 2pt 0; }
  table { border-collapse: collapse; margin-top: 12pt; }
  .bordered th, .bordered td { border: 0.75pt solid #333; padding: 3pt 6pt; }
  .plain th, .plain td { padding: 2pt 14pt 2pt 0; }
  th { text-align: left; }
  .num { text-align: right; }
  .note { margin-top: 14pt; font-size: 9pt; }
`;

const page = (body) => `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>${body}</body></html>`;
const header = `<h1>Batch sheet</h1><p>SYNTHETIC TEST DATA - not a real formula</p><p>Product: Test Lemon Lime Soda</p><p>Finished batch volume: 1,000 L</p>`;

const bordered = page(`${header}
  <table class="bordered"><thead><tr><th>Item No</th><th>Ingredient</th><th class="num">Quantity</th><th>Unit</th><th>Notes</th></tr></thead>
  <tbody>${rows.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="num">${r[2]}</td><td>${r[3]}</td><td>${r[4]}</td></tr>`).join("")}</tbody></table>
  <p class="note">Prepared by: Test User &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; Checked by: Test Reviewer</p>`);

// No borders, quantity in kilograms from the header, a percentage column, no item numbers.
const plainRows = [["Filtered water", "850.00", "85.49"], ["Cane sugar", "95.00", "9.55"], ["Lemon juice concentrate", "45.50", "4.58"], ["Citric acid", "2.25", "0.23"], ["Natural lemon lime flavor", "1.15", "0.12"], ["Ascorbic acid", "0.35", "0.04"]];
const plain = page(`${header}
  <table class="plain"><thead><tr><th>Ingredient</th><th class="num">Weight (kg)</th><th class="num">Formula %</th></tr></thead>
  <tbody>${plainRows.map((r) => `<tr><td>${r[0]}</td><td class="num">${r[1]}</td><td class="num">${r[2]}</td></tr>`).join("")}</tbody></table>`);

// A long table that continues on a second page. Chromium repeats the header row on each page.
const many = Array.from({ length: 58 }, (_, i) => [String(2001 + i), `Test ingredient ${String(i + 1).padStart(2, "0")}`, (10 + i * 0.5).toFixed(2), "kg"]);
const long = page(`${header}
  <table class="bordered"><thead><tr><th>Item No</th><th>Ingredient</th><th class="num">Quantity</th><th>Unit</th></tr></thead>
  <tbody>${many.map((r) => `<tr><td>${r[0]}</td><td>${r[1]}</td><td class="num">${r[2]}</td><td>${r[3]}</td></tr>`).join("")}</tbody></table>`);

// A page with no text at all: one drawn shape, the way a scanned page is one picture.
const scan = page(`<svg width="400" height="300"><rect x="10" y="10" width="380" height="280" fill="#ccc"/><line x1="10" y1="60" x2="390" y2="60" stroke="#333"/></svg>`);

const browser = await chromium.launch();
const ctx = await browser.newContext();
for (const [name, html] of [["bordered-table.pdf", bordered], ["plain-table.pdf", plain], ["two-pages.pdf", long], ["no-text.pdf", scan]]) {
  const p = await ctx.newPage();
  await p.setContent(html);
  const pdf = await p.pdf({ format: "Letter", margin: { top: "0.75in", bottom: "0.75in", left: "0.75in", right: "0.75in" } });
  await writeFile(path.join(here, name), pdf);
  console.log(name, pdf.length, "bytes");
  await p.close();
}
await browser.close();
