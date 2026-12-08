import Papa from "papaparse";
import { Dec, dec } from "../decimal";
import { Unit, isMassUnit, parseUnit, toGrams } from "../units";

/**
 * Batch sheet import: turns a grid of cells (from CSV, XLSX or pasted text) into proposed
 * formulation lines. Pure and deterministic; the UI shows a preview and the user confirms
 * or corrects everything before it is saved.
 */
export type Cell = string | number | null;
export type Grid = Cell[][];

export interface SheetGrid {
  name: string;
  rows: Grid;
  /** Cells whose value came from a cached formula result (never recalculated). */
  formulaCells: { row: number; col: number }[];
  /**
   * Set when the grid did not come from a spreadsheet: "pdf" was rebuilt from the text of a PDF page,
   * where rows and columns are inferred; "pdf-ai" was transcribed from the PDF by an AI service.
   */
  origin?: "pdf" | "pdf-ai";
}

export type ColumnRole = "ingredient" | "quantity" | "unit" | "percent" | "sku" | "notes" | "ignore";

export interface ColumnMapping {
  headerRow: number;
  columns: ColumnRole[];
  /** Unit implied by a header such as "Weight (kg)", per column index. */
  headerUnits: (Unit | null)[];
}

export interface ImportLine {
  sourceRow: number;
  name: string;
  sku?: string;
  quantity: string | null;
  unit: Unit | null;
  rawUnit?: string;
  percent: string | null;
  notes?: string;
  issues: string[];
}

export interface ImportFinding {
  severity: "info" | "warning" | "blocking";
  message: string;
  row?: number;
}

export interface ImportPreview {
  sheetName: string;
  mapping: ColumnMapping;
  lines: ImportLine[];
  declaredTotals: { row: number; label: string; quantity: string | null; unit: Unit | null }[];
  metadata: { productName?: string; batchYield?: { value: string; unit: Unit } };
  findings: ImportFinding[];
}

const HEADER_SYNONYMS: Record<Exclude<ColumnRole, "ignore">, RegExp> = {
  ingredient: /^(ingredient|ingredients|material|raw material|component|description|item|item description|ingredient name)\b/i,
  sku: /^(sku|item ?(no|number|#|code)|part ?(no|number)|material ?(no|code|#)|code)\b/i,
  quantity: /^(qty|quantity|amount|weight|mass|volume|net ?wt|batch qty|kg|kgs|g|grams|lbs?|pounds|gal|gallons|l|liters|litres|ml)\b/i,
  unit: /^(unit|units|uom|u\/m)\b/i,
  percent: /^(%|percent|percentage|formula ?%|% ?w\/w|inclusion|inclusion rate|usage ?%)/i,
  notes: /^(notes?|comments?|remarks?)\b/i,
};

const cellText = (c: Cell | undefined): string => (c === null || c === undefined ? "" : String(c).trim());

/** Unit implied by a header, e.g. "Weight (kg)" → kg, "Lbs" → lb. */
export function headerUnit(header: string): Unit | null {
  const paren = header.match(/\(([^)]+)\)/);
  if (paren) return parseUnit(paren[1]);
  const bare = parseUnit(header);
  return bare;
}

export function guessRole(header: string): ColumnRole {
  const h = header.trim();
  if (!h) return "ignore";
  for (const role of ["percent", "sku", "unit", "notes", "ingredient", "quantity"] as const) {
    if (HEADER_SYNONYMS[role].test(h)) return role;
  }
  return "ignore";
}

/** Picks the header row: the row in the first 40 with the most recognised header cells. */
export function detectHeaderRow(rows: Grid): number {
  let best = -1;
  let bestScore = 0;
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const roles = rows[r].map((c) => guessRole(cellText(c)));
    const score = new Set(roles.filter((x) => x !== "ignore")).size;
    const hasIngredient = roles.includes("ingredient");
    const adjusted = score + (hasIngredient ? 1 : 0);
    if (adjusted > bestScore && hasIngredient) {
      best = r;
      bestScore = adjusted;
    }
  }
  return best;
}

export function proposeMapping(rows: Grid, headerRow = detectHeaderRow(rows)): ColumnMapping | null {
  if (headerRow < 0) return null;
  const header = rows[headerRow].map(cellText);
  const columns = header.map(guessRole);
  // Only one ingredient column; later matches become notes/ignored.
  let seenIngredient = false;
  columns.forEach((c, i) => {
    if (c === "ingredient") {
      if (seenIngredient) columns[i] = "ignore";
      seenIngredient = true;
    }
  });
  // A column with no heading whose cells are all units ("kg", "g", "L") is the unit column.
  if (!columns.includes("unit")) {
    const body = rows.slice(headerRow + 1, headerRow + 51);
    const unitColumn = columns.findIndex((role, i) => {
      if (role !== "ignore" || header[i]) return false;
      const cells = body.map((r) => cellText(r[i])).filter(Boolean);
      return cells.length >= 2 && cells.filter((c) => parseUnit(c) !== null).length >= cells.length * 0.8;
    });
    if (unitColumn >= 0) columns[unitColumn] = "unit";
  }
  return { headerRow, columns, headerUnits: header.map((h, i) => (columns[i] === "quantity" ? headerUnit(h) : null)) };
}

const TOTAL_RE = /^(sub\s*-?\s*total|total|grand total|batch total|totals?)\b/i;
/** A page number on its own, such as "Page 2", "Page 2 of 5" or "2 / 5". */
const PAGE_FURNITURE_RE = /^(page\s*\d+(\s*(of|\/)\s*\d+)?|\d+\s*(of|\/)\s*\d+)$/i;

/** "Row 4", "Rows 4 and 9", "Rows 4, 9, 12 and 3 more" (numbered as the user sees them, from 1). */
function rowList(rows: number[]): string {
  const shown = rows.slice(0, 6).map((r) => r + 1);
  const more = rows.length - shown.length;
  if (shown.length === 1) return `Row ${shown[0]}`;
  if (more > 0) return `Rows ${shown.join(", ")} and ${more} more`;
  return `Rows ${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

/** Parses "1,250.5", "1 250", "25 kg" (number part only). Returns null for non-numbers. */
export function parseNumber(c: Cell): string | null {
  if (typeof c === "number") return Number.isFinite(c) ? dec(c).toString() : null;
  const t = cellText(c).replace(/[,\s]/g, "").replace(/%$/, "");
  if (!t || !/^-?\d*\.?\d+(e-?\d+)?$/i.test(t)) return null;
  return dec(t).toString();
}

/** Splits "25 kg" into number + unit when a quantity cell carries its own unit. */
function splitQuantityUnit(c: Cell): { q: string | null; u: string | null } {
  if (typeof c === "number") return { q: parseNumber(c), u: null };
  const m = cellText(c).match(/^(-?[\d,.\s]+)\s*([a-zA-Z#][a-zA-Z.\s()]*)$/);
  if (m) return { q: parseNumber(m[1]), u: m[2].trim() };
  return { q: parseNumber(c), u: null };
}

/** Reads "Product: X" and "Finished batch volume: 1,000 L" style lines above the header. */
function readMetadata(rows: Grid, headerRow: number): ImportPreview["metadata"] {
  const meta: ImportPreview["metadata"] = {};
  for (let r = 0; r < headerRow; r++) {
    const cells = rows[r].map(cellText).filter(Boolean);
    const joined = cells.join(" ");
    const kv = joined.match(/^([^:]+):\s*(.+)$/) ?? (cells.length >= 2 ? [joined, cells[0], cells.slice(1).join(" ")] : null);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const val = kv[2].replace(/["']/g, "").trim();
    if (/product|item name|formula name/.test(key) && !meta.productName) meta.productName = val;
    if (/yield|batch (size|volume|weight)|finished/.test(key)) {
      const { q, u } = splitQuantityUnit(val);
      const unit = u ? parseUnit(u) : null;
      if (q && unit) meta.batchYield = { value: q, unit };
    }
  }
  return meta;
}

export function extractLines(sheet: SheetGrid, mapping: ColumnMapping): ImportPreview {
  const rows = sheet.rows;
  const col = (role: ColumnRole) => mapping.columns.indexOf(role);
  const iName = col("ingredient");
  const iQty = col("quantity");
  const iUnit = col("unit");
  const iPct = col("percent");
  const iSku = col("sku");
  const iNotes = col("notes");
  const findings: ImportFinding[] = [];
  const lines: ImportLine[] = [];
  const declaredTotals: ImportPreview["declaredTotals"] = [];

  if (iName < 0) findings.push({ severity: "blocking", message: "No ingredient column is mapped." });
  if (iQty < 0 && iPct < 0) findings.push({ severity: "blocking", message: "Map a quantity or a percentage column." });

  const fromPdf = sheet.origin === "pdf" || sheet.origin === "pdf-ai";
  if (sheet.origin === "pdf") {
    findings.push({ severity: "warning", message: "This sheet was read from a PDF, where rows and columns are worked out from where the text sits on the page. Compare each line with the original. A name that wraps onto a second line in the PDF comes in as a row of its own." });
  }
  if (sheet.origin === "pdf-ai") {
    findings.push({ severity: "warning", message: "This sheet was read from a PDF by an AI service, which can misread or make up text. Check every name and number against the original before you use it." });
  }
  const headerKey = (rows[mapping.headerRow] ?? []).map(cellText).join("\u0001");
  const repeatedHeaders: number[] = [];
  const outsideTable: number[] = [];

  const formulaRows = new Set(sheet.formulaCells.map((f) => f.row));
  for (let r = mapping.headerRow + 1; r < rows.length; r++) {
    const row = rows[r] ?? [];
    const name = iName >= 0 ? cellText(row[iName]) : "";
    const allBlank = row.every((c) => cellText(c) === "");
    if (allBlank) continue;
    // A long table repeats its headings at the top of each printed page.
    if (row.map(cellText).join("\u0001") === headerKey) {
      repeatedHeaders.push(r);
      continue;
    }

    let q: string | null = null;
    let rawUnit: string | null = null;
    if (iQty >= 0) {
      const s = splitQuantityUnit(row[iQty]);
      q = s.q;
      rawUnit = s.u;
    }
    if (iUnit >= 0 && cellText(row[iUnit])) rawUnit = cellText(row[iUnit]);
    let unit: Unit | null = rawUnit ? parseUnit(rawUnit) : null;
    if (!rawUnit && iQty >= 0) unit = mapping.headerUnits[iQty] ?? null;
    const pct = iPct >= 0 ? parseNumber(row[iPct]) : null;

    if (TOTAL_RE.test(name)) {
      declaredTotals.push({ row: r, label: name, quantity: q, unit });
      continue;
    }
    // A PDF page also carries text that is not in the table: footers, page numbers, sign-off lines.
    if (fromPdf && iName >= 0 && q === null && pct === null && (!name || PAGE_FURNITURE_RE.test(name))) {
      outsideTable.push(r);
      continue;
    }

    const issues: string[] = [];
    if (!name) issues.push("Missing ingredient name.");
    if (q === null && pct === null) issues.push("Missing quantity.");
    if (q !== null && dec(q).lt(0)) issues.push("Negative quantity.");
    if (q !== null && !unit) issues.push(rawUnit ? `Unit "${rawUnit}" not recognised; choose the unit (for "oz", pick weight or fluid ounces).` : "Missing unit.");
    if (formulaRows.has(r)) issues.push("Value came from a spreadsheet formula; confirm it.");
    lines.push({
      sourceRow: r,
      name,
      sku: iSku >= 0 ? cellText(row[iSku]) || undefined : undefined,
      quantity: q,
      unit,
      rawUnit: rawUnit ?? undefined,
      percent: pct,
      notes: iNotes >= 0 ? cellText(row[iNotes]) || undefined : undefined,
      issues,
    });
  }

  if (repeatedHeaders.length) findings.push({ severity: "info", row: repeatedHeaders[0], message: `${rowList(repeatedHeaders)} ${repeatedHeaders.length === 1 ? "repeats" : "repeat"} the column headings and ${repeatedHeaders.length === 1 ? "was" : "were"} left out.` });
  if (outsideTable.length) findings.push({ severity: "info", row: outsideTable[0], message: `${rowList(outsideTable)} ${outsideTable.length === 1 ? "has" : "have"} no ingredient or quantity (text outside the table, such as a footer) and ${outsideTable.length === 1 ? "was" : "were"} left out.` });

  const names = new Map<string, number>();
  for (const l of lines) {
    const k = l.name.toLowerCase();
    if (!k) continue;
    names.set(k, (names.get(k) ?? 0) + 1);
  }
  for (const [n, count] of names) if (count > 1) findings.push({ severity: "warning", message: `"${n}" appears ${count} times. Confirm these are separate additions.` });
  for (const l of lines) for (const i of l.issues) findings.push({ severity: i.startsWith("Value came") ? "warning" : "blocking", row: l.sourceRow, message: `Row ${l.sourceRow + 1}: ${i}` });

  findings.push(...verifyTotals(lines, declaredTotals));
  if (iPct >= 0 && lines.length) {
    const sum = lines.reduce((s, l) => (l.percent ? s.plus(l.percent) : s), dec(0));
    if (!sum.minus(100).abs().lte("0.01")) findings.push({ severity: "warning", message: `Formula percentages add up to ${sum.toString()}%, not 100%.` });
  }

  return { sheetName: sheet.name, mapping, lines, declaredTotals, metadata: readMetadata(rows, mapping.headerRow), findings };
}

/**
 * Independently re-adds mass-based lines and compares with any declared total. Volume lines
 * are excluded from mass totals because they need densities. Spreadsheet totals are never trusted.
 */
export function verifyTotals(lines: ImportLine[], totals: ImportPreview["declaredTotals"]): ImportFinding[] {
  const out: ImportFinding[] = [];
  for (const t of totals) {
    if (!t.quantity || !t.unit || !isMassUnit(t.unit)) {
      out.push({ severity: "info", row: t.row, message: `Row ${t.row + 1} ("${t.label}") looks like a total and was not imported as an ingredient.` });
      continue;
    }
    let sum: Dec = dec(0);
    let skipped = 0;
    for (const l of lines) {
      if (l.sourceRow > t.row) continue;
      if (l.quantity && l.unit && isMassUnit(l.unit)) sum = sum.plus(toGrams(l.quantity, l.unit));
      else skipped++;
    }
    const declared = toGrams(t.quantity, t.unit);
    const diff = sum.minus(declared).abs();
    const tolerance = declared.mul("0.0005").plus("0.001");
    if (skipped === 0 && diff.gt(tolerance)) {
      out.push({ severity: "warning", row: t.row, message: `Declared "${t.label}" is ${t.quantity} ${t.unit}, but the lines above add up to ${sum.div(toGrams(1, t.unit)).toDecimalPlaces(4).toString()} ${t.unit}.` });
    } else if (skipped > 0) {
      out.push({ severity: "info", row: t.row, message: `"${t.label}" could not be fully checked because ${skipped} line(s) are by volume or missing units.` });
    }
  }
  return out;
}

/** CSV or pasted tab-separated text → grid. */
export function parseDelimitedText(text: string): SheetGrid {
  const res = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: false, delimiter: "" });
  return { name: "Sheet 1", rows: res.data as Grid, formulaCells: [] };
}

/** Escapes a cell for CSV export so spreadsheet apps never treat it as a formula. */
export function sanitizeCsvCell(value: string): string {
  let v = value;
  if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
  if (/[",\n\r]/.test(v)) v = `"${v.replace(/"/g, '""')}"`;
  return v;
}

/** Converts percentage lines to quantities using a batch weight. */
export function scalePercentLines(lines: ImportLine[], batchWeight: { value: string; unit: Unit }): ImportLine[] {
  if (!isMassUnit(batchWeight.unit)) throw new Error("Percentage formulas need a batch weight (mass), not a volume.");
  return lines.map((l) =>
    l.quantity === null && l.percent !== null
      ? { ...l, quantity: dec(batchWeight.value).mul(l.percent).div(100).toString(), unit: batchWeight.unit, issues: l.issues.filter((i) => i !== "Missing quantity.") }
      : l,
  );
}
