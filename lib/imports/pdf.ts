import "server-only";
import { getDocumentProxy, inspectPages } from "unpdf";
import type { SheetGrid } from "./batchSheet";
import { runsToGrid, type PdfTextRun } from "./pdfTable";

/**
 * Reads the text of a PDF and lays it out as grids, one per page, so a PDF batch sheet goes through
 * the same header detection and column mapping as a spreadsheet.
 *
 * Deterministic and local: the text is read with PDF.js (bundled by `unpdf`), nothing is sent to
 * another service, and there is no OCR. A page that is only a picture of text therefore reads as
 * empty, and the caller is told so instead of getting guessed values.
 */
export const MAX_PDF_PAGES = 20;
const MAX_RUNS_PER_PAGE = 20_000;
/** Stop starting new pages after this long, so one slow file cannot hold a request open. */
const TIME_BUDGET_MS = 15_000;
/** Text within this angle of a quarter turn counts as lying along that direction. */
const ANGLE_TOLERANCE = (5 * Math.PI) / 180;
/** Space left between pages when they are stacked into one sheet, in points. */
const PAGE_GAP = 40;
/** Largest image PDF.js may decode while a page is inspected, in pixels. */
const MAX_IMAGE_PIXELS = 16_777_216;

/** A problem with the file itself. The message is written for the person who uploaded it. */
export class PdfReadError extends Error {
  constructor(message: string, public kind: "password" | "damaged" | "no-text") {
    super(message);
  }
}

export interface PdfReadResult {
  sheets: SheetGrid[];
  /** Things the user should know about how the file was read, in plain sentences. */
  notices: string[];
}

interface TextItem {
  str: string;
  transform: number[];
  width: number;
  height: number;
  /** True for a fixed-width font. */
  mono?: boolean;
}

interface PageText {
  number: number;
  runs: PdfTextRun[];
  /** Characters left out because they run at an angle to the rest of the page. */
  angledCharacters: number;
  truncated: boolean;
}

const QUARTER = Math.PI / 2;

/**
 * Places the text of one page in display coordinates (x to the right, y downward), the way the
 * page looks on screen. A table printed sideways is turned upright: the direction most of the text
 * runs in is treated as horizontal, and text in any other direction (a watermark, a sideways
 * margin note) is left out and counted.
 */
export function placeText(items: TextItem[], viewport: number[]): { runs: PdfTextRun[]; angledCharacters: number } {
  const [va, vb, vc, vd, ve, vf] = viewport;
  const scale = Math.hypot(va, vb);
  const placed: { quarter: number | null; x: number; y: number; text: string; width: number; height: number; mono?: boolean }[] = [];
  for (const item of items) {
    if (typeof item.str !== "string" || item.str.trim() === "") continue;
    const [a, b, c, d, e, f] = item.transform;
    // Viewport transform applied to the text transform.
    const dirX = va * a + vc * b;
    const dirY = vb * a + vd * b;
    const upX = va * c + vc * d;
    const upY = vb * c + vd * d;
    const x = va * e + vc * f + ve;
    const y = vb * e + vd * f + vf;
    if (![dirX, dirY, x, y].every(Number.isFinite) || (dirX === 0 && dirY === 0)) continue;
    const angle = Math.atan2(dirY, dirX);
    const turns = Math.round(angle / QUARTER);
    const quarter = Math.abs(angle - turns * QUARTER) <= ANGLE_TOLERANCE ? ((turns % 4) + 4) % 4 : null;
    placed.push({ quarter, x, y, text: item.str, width: item.width * scale, height: Math.hypot(upX, upY) || item.height * scale, mono: item.mono });
  }

  const weight = [0, 0, 0, 0];
  for (const p of placed) if (p.quarter !== null) weight[p.quarter] += p.text.trim().length;
  const main = weight.indexOf(Math.max(...weight));

  const runs: PdfTextRun[] = [];
  let angledCharacters = 0;
  for (const p of placed) {
    if (p.quarter !== main) {
      angledCharacters += p.text.trim().length;
      continue;
    }
    // Turn the page so the main reading direction points right and lines advance downward.
    const [x, y] = main === 0 ? [p.x, p.y] : main === 1 ? [p.y, -p.x] : main === 2 ? [-p.x, -p.y] : [-p.y, p.x];
    runs.push({ text: p.text, x, y, width: p.width, height: p.height, mono: p.mono });
  }
  return { runs, angledCharacters };
}

const gridWidth = (rows: SheetGrid["rows"]) => rows.reduce((w, r) => Math.max(w, r.length), 0);

/**
 * Adds the sheet that joins every page. When every page has the same columns the table runs across
 * pages, so the joined sheet is offered first; otherwise the pages come first.
 */
export function addJoinedSheet(sheets: SheetGrid[], all: SheetGrid): void {
  const widths = new Set(sheets.map((s) => gridWidth(s.rows)).filter((w) => w >= 2));
  if (widths.size === 1 && widths.has(gridWidth(all.rows))) sheets.unshift(all);
  else sheets.push(all);
}

const pageList = (numbers: number[]) => (numbers.length === 1 ? `Page ${numbers[0]}` : `Pages ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`);

/** Stacks the pages top to bottom so a table that continues over several pages reads as one. */
function stackPages(pages: PageText[]): PdfTextRun[] {
  const out: PdfTextRun[] = [];
  let offset = 0;
  for (const page of pages) {
    if (!page.runs.length) continue;
    const top = Math.min(...page.runs.map((r) => r.y - r.height));
    const bottom = Math.max(...page.runs.map((r) => r.y));
    for (const r of page.runs) out.push({ ...r, y: r.y - top + offset });
    offset += bottom - top + PAGE_GAP;
  }
  return out;
}

export async function readPdf(data: Uint8Array): Promise<PdfReadResult> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(data, { verbosity: 0, maxImageSize: MAX_IMAGE_PIXELS });
  } catch (e) {
    if ((e as { name?: string } | null)?.name === "PasswordException") {
      throw new PdfReadError("This PDF is password-protected. Save a copy without the password and upload that.", "password");
    }
    throw new PdfReadError("This file could not be read as a PDF. It may be damaged or incomplete.", "damaged");
  }

  try {
    const notices: string[] = [];
    const total = pdf.numPages;
    const started = Date.now();
    const pages: PageText[] = [];
    for (let n = 1; n <= Math.min(total, MAX_PDF_PAGES); n++) {
      if (n > 1 && Date.now() - started > TIME_BUDGET_MS) break;
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const items: TextItem[] = [];
      for (const i of content.items) {
        if ("str" in i) items.push({ str: i.str, transform: i.transform, width: i.width, height: i.height, mono: content.styles[i.fontName]?.fontFamily === "monospace" });
      }
      const { runs, angledCharacters } = placeText(items.slice(0, MAX_RUNS_PER_PAGE), page.getViewport({ scale: 1 }).transform);
      pages.push({ number: n, runs, angledCharacters, truncated: items.length > MAX_RUNS_PER_PAGE });
      page.cleanup();
    }

    const withText = pages.filter((p) => p.runs.length > 0);
    if (!withText.length) {
      throw new PdfReadError("This PDF has no text that can be read. It is probably a scan or a photo of a page, and the built-in reader cannot read pictures of text. Upload a PDF saved directly from the program that made the sheet, or an .xlsx or .csv file.", "no-text");
    }

    if (pages.length < total) {
      notices.push(
        pages.length < Math.min(total, MAX_PDF_PAGES)
          ? `This PDF took too long to read, so only the first ${pages.length} of ${total} pages were read.`
          : `This PDF has ${total} pages. Only the first ${MAX_PDF_PAGES} were read.`,
      );
    }
    const empty = pages.filter((p) => !p.runs.length).map((p) => p.number);
    if (empty.length) notices.push(`${pageList(empty)} had no text that can be read and ${empty.length === 1 ? "was" : "were"} left out. A scanned page or a picture of a table cannot be read.`);
    const angled = pages.filter((p) => p.runs.length && p.angledCharacters > 0).map((p) => p.number);
    if (angled.length) notices.push(`${pageList(angled)}: text that runs at an angle to the rest of the page (such as a watermark or a sideways note) was left out.`);
    const cut = pages.filter((p) => p.truncated).map((p) => p.number);
    if (cut.length) notices.push(`${pageList(cut)} had more text than can be read at once, so only part was read.`);
    if (await looksLikeOcr(pdf, withText[0].number)) {
      notices.push("The text in this PDF appears to be an OCR layer over a scan. Letters and digits may have been misread when the scan was made, so check every value against the original.");
    }

    const sheets: SheetGrid[] = withText.map((p) => ({ name: `Page ${p.number}`, rows: runsToGrid(p.runs), formulaCells: [], origin: "pdf" }));
    if (sheets.length > 1) addJoinedSheet(sheets, { name: "All pages", rows: runsToGrid(stackPages(withText)), formulaCells: [], origin: "pdf" });
    return { sheets, notices };
  } finally {
    await pdf.loadingTask.destroy().catch(() => undefined);
  }
}

/**
 * True when most of a page's text is drawn invisibly, which is how OCR software stores the text it
 * recognised on top of a scanned image. Only one page is inspected because this decodes its images.
 */
async function looksLikeOcr(pdf: Awaited<ReturnType<typeof getDocumentProxy>>, pageNumber: number): Promise<boolean> {
  try {
    const { pages } = await inspectPages(pdf, { pages: [pageNumber] });
    const page = pages[0];
    return !!page && page.textLength > 0 && page.invisibleTextLength >= page.textLength / 2;
  } catch {
    return false;
  }
}
