import "server-only";
import ExcelJS from "exceljs";
import type { Cell, SheetGrid } from "./batchSheet";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

/**
 * Reads an .xlsx workbook into grids. ExcelJS never executes macros or formulas: formula cells
 * contribute their cached result and are recorded so the preview can ask the user to confirm them.
 * Merged cells take the value of their top-left cell.
 */
export async function readXlsx(data: ArrayBuffer): Promise<SheetGrid[]> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const sheets: SheetGrid[] = [];
  wb.eachSheet((ws) => {
    const rows: Cell[][] = [];
    const formulaCells: SheetGrid["formulaCells"] = [];
    const maxCol = Math.min(ws.columnCount, 60);
    const maxRow = Math.min(ws.rowCount, 2000);
    for (let r = 1; r <= maxRow; r++) {
      const row = ws.getRow(r);
      const out: Cell[] = [];
      for (let c = 1; c <= maxCol; c++) {
        let cell = row.getCell(c);
        if (cell.isMerged && cell.master && cell.master.address !== cell.address) cell = cell.master;
        const v = cell.value as unknown;
        out.push(toCell(v, () => formulaCells.push({ row: r - 1, col: c - 1 })));
      }
      rows.push(out);
    }
    sheets.push({ name: ws.name, rows, formulaCells });
  });
  return sheets;
}

function toCell(v: unknown, onFormula: () => void): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "string") return v;
  if (typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("formula" in o || "sharedFormula" in o) {
      onFormula();
      return toCell(o.result, () => {});
    }
    if (Array.isArray(o.richText)) return (o.richText as { text: string }[]).map((t) => t.text).join("");
    if ("text" in o) return String(o.text);
    if ("error" in o) return null;
  }
  return null;
}

/** Validates an upload by size, extension and file signature before parsing. */
export function validateUpload(name: string, bytes: Uint8Array): { kind: "xlsx" | "csv" } | { error: string } {
  if (bytes.byteLength > MAX_UPLOAD_BYTES) return { error: "File is larger than 5 MB." };
  const lower = name.toLowerCase();
  if (lower.endsWith(".xlsm") || lower.endsWith(".xls")) return { error: "Only .xlsx and .csv files are supported. Save macro-enabled or legacy workbooks as .xlsx first." };
  if (lower.endsWith(".xlsx")) {
    const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
    return isZip ? { kind: "xlsx" } : { error: "This .xlsx file is not a valid workbook." };
  }
  if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".tsv")) {
    if (bytes.subarray(0, 4096).some((b) => b === 0)) return { error: "This CSV file contains binary data." };
    return { kind: "csv" };
  }
  return { error: "Unsupported file type. Upload .xlsx or .csv." };
}
