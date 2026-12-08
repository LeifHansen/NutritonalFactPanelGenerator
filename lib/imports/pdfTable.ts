import type { Grid } from "./batchSheet";

/**
 * Rebuilds a table from the text of a PDF page. A PDF stores no rows or columns, only pieces of
 * text with a position, so the grid is worked out from where the text sits:
 *
 *   1. Text on the same baseline becomes a line, and text separated by more than a word space
 *      becomes separate fragments (candidate cells).
 *   2. Cells that sit so close together that they read as one fragment, such as a right-aligned
 *      number next to left-aligned text in a sheet saved as PDF, are split where a column edge
 *      runs through the same gap on several lines.
 *   3. The most common fragment count among the lines is taken as the table's column count. The
 *      lines with exactly that many fragments fix where each column sits.
 *   4. Every other fragment goes to the column it overlaps. A fragment that sits where no column
 *      is adds a column of its own, so an optional notes column is not folded into its neighbour.
 *
 * Pure and deterministic. No text is dropped or invented, apart from ruled lines drawn with
 * characters ("--------"): a line that does not fit the table is kept as a row, and the import
 * preview is where the user checks the result.
 */
export interface PdfTextRun {
  text: string;
  /** Left edge, in points from the left of the page. */
  x: number;
  /** Baseline, in points measured downward from the top of the page. */
  y: number;
  width: number;
  /** Font height in points. */
  height: number;
  /** Set for fixed-width fonts, where every character is equally wide. */
  mono?: boolean;
}

/** One word. Edges inside a run are estimated from character widths; a run's own edges are exact. */
interface Word {
  text: string;
  x0: number;
  x1: number;
}

interface Fragment {
  x0: number;
  x1: number;
  height: number;
  words: Word[];
}

interface Line {
  y: number;
  height: number;
  fragments: Fragment[];
}

interface Column {
  x0: number;
  x1: number;
}

/** Runs closer than this share of the font height belong to the same cell (PDF.js uses the same limit). */
const CELL_GAP = 0.6;
/** Runs further apart than this share of the font height get a space between them. */
const WORD_GAP = 0.15;
/** Baselines closer than this share of the font height are the same line (allows super- and subscripts). */
const LINE_TOLERANCE = 0.35;
/** Adjacent columns that overlap by more than this share of the narrower one are not a clean table. */
const MAX_COLUMN_OVERLAP = 0.5;

export const MAX_GRID_ROWS = 2000;
export const MAX_GRID_COLUMNS = 60;

const NUMBER_LIKE = /^[-+(]?\s*[$€£]?\s*\d[\d\s.,]*\)?\s*%?$/;
/** A row of dashes or similar drawn with characters: decoration, not data. */
const RULE_LINE = /^[-_=.·•*~─━—–]{4,}$/;
/** Slack, in points, when comparing estimated word edges. */
const EDGE_SLACK = 1;
/** A word reaching this far past a column edge on both sides lies across it. */
const CROSSING = 1.5;
/** A column edge needs the same gap on at least this many lines. */
const MIN_ALIGNED_LINES = 3;

/**
 * Advance widths of printable ASCII in Helvetica, per 1000 units of font size. Used only to place
 * word boundaries inside a run in proportion to its measured width, which holds up across
 * proportional fonts because the widths of characters relative to each other are similar.
 */
// prettier-ignore
const CHAR_WIDTHS = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

function charWidth(ch: string, mono: boolean | undefined): number {
  const code = ch.codePointAt(0) ?? 0;
  if (code >= 0x2e80) return 1000; // CJK and other full-width scripts
  if (mono) return 600;
  return CHAR_WIDTHS[code - 32] ?? 556;
}

const SPACE = /\s/;

/** Splits a run into words and places each one inside the run's measured width. */
function wordsOf(run: PdfTextRun): Word[] {
  const chars = Array.from(run.text);
  const widths = chars.map((ch) => (SPACE.test(ch) ? charWidth(" ", run.mono) : charWidth(ch, run.mono)));
  const total = widths.reduce((a, b) => a + b, 0) || 1;
  const at = (units: number) => run.x + (run.width * units) / total;
  const words: Word[] = [];
  let text = "";
  let from = 0;
  let acc = 0;
  chars.forEach((ch, i) => {
    if (SPACE.test(ch)) {
      if (text) words.push({ text, x0: at(from), x1: at(acc) });
      text = "";
    } else {
      if (!text) from = acc;
      text += ch;
    }
    acc += widths[i];
  });
  if (text) words.push({ text, x0: at(from), x1: at(acc) });
  return words.filter((w) => !RULE_LINE.test(w.text));
}

const textOf = (f: Fragment) => f.words.map((w) => w.text).join(" ");

/** Groups runs into lines (top to bottom) and each line into fragments (left to right). */
export function groupLines(runs: PdfTextRun[]): Line[] {
  const usable = runs.filter((r) => r.text.trim() !== "" && Number.isFinite(r.x) && Number.isFinite(r.y) && Number.isFinite(r.width));
  usable.sort((a, b) => a.y - b.y || a.x - b.x);

  const rows: { y: number; height: number; runs: PdfTextRun[] }[] = [];
  for (const run of usable) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(run.y - row.y) <= LINE_TOLERANCE * Math.max(run.height, row.height)) {
      row.runs.push(run);
      row.height = Math.max(row.height, run.height);
    } else {
      rows.push({ y: run.y, height: run.height, runs: [run] });
    }
  }

  const lines: Line[] = [];
  for (const row of rows) {
    const sorted = [...row.runs].sort((a, b) => a.x - b.x);
    const fragments: Fragment[] = [];
    let previous: PdfTextRun | null = null;
    for (const run of sorted) {
      // Bold is sometimes faked by drawing the same text twice a hair apart; keep one copy.
      if (previous && run.text.trim() === previous.text.trim() && Math.abs(run.x - previous.x) < 1) continue;
      previous = run;
      const words = wordsOf(run);
      if (!words.length) continue;
      const current = fragments[fragments.length - 1];
      const height = Math.max(run.height, current?.height ?? 0);
      const gap = current ? words[0].x0 - current.x1 : Infinity;
      if (current && gap < CELL_GAP * height) {
        if (Math.abs(gap) <= WORD_GAP * height) {
          // No space between the runs (a change of font mid-word): the word continues.
          const last = current.words[current.words.length - 1];
          const first = words.shift()!;
          last.text += first.text;
          last.x1 = Math.max(last.x1, first.x1);
        }
        current.words.push(...words);
        current.x1 = Math.max(current.x1, current.words[current.words.length - 1].x1);
        current.height = height;
      } else {
        fragments.push({ x0: words[0].x0, x1: words[words.length - 1].x1, height: run.height, words });
      }
    }
    if (fragments.length) lines.push({ y: row.y, height: row.height, fragments });
  }
  splitAtColumnEdges(lines);
  return lines;
}

/** Mostly digits: an item number, a quantity, a percentage. */
function numericish(text: string): boolean {
  const digits = text.replace(/\D/g, "").length;
  return digits > 0 && digits * 2 >= Array.from(text).length;
}

interface Gap {
  line: number;
  /** Right edge of the number before the gap and left edge of the word after it. */
  a: number;
  b: number;
  lo: number;
  hi: number;
}

/** The point covered by the most gaps, with the gaps that cover it. */
function busiestPoint(gaps: Gap[]): Gap[] {
  const events = gaps.flatMap((g) => [{ x: g.lo, open: 1 }, { x: g.hi, open: -1 }]).sort((a, b) => a.x - b.x || b.open - a.open);
  let count = 0;
  let best = 0;
  let at = 0;
  for (const e of events) {
    count += e.open;
    if (count > best) {
      best = count;
      at = e.x;
    }
  }
  return gaps.filter((g) => g.lo <= at && at <= g.hi);
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const near = (a: number, b: number) => Math.abs(a - b) <= CROSSING;
const lastWord = (f: Fragment) => f.words[f.words.length - 1];

/**
 * Splits fragments that hold two cells. Text closer together than a wide space reads as one
 * fragment, which is what happens where a right-aligned number meets left-aligned text ("1001
 * Filtered water", "850 kg"). The space after the number is a column edge when:
 *
 *   - three or more lines agree on it: lines with the same gap after a number, plus nearby lines
 *     where a separate number ends or a separate cell starts at that same position;
 *   - a nearby line has two separate cells with that edge between them (usually the header row);
 *   - no word on the lines in between lies across it (one in ten may, for a stray note).
 *
 * Only a number followed by words is split, because a number column placed after a text column
 * leaves a visible gap and never merges with it, so a name that ends in a number ("Flavor 12")
 * stays whole. A gap between two numbers is split only where other numbers on nearby lines end at
 * exactly that position, so "1 250" cannot turn into 1 and 250.
 */
function splitAtColumnEdges(lines: Line[]): void {
  const rejected: number[] = [];
  for (let round = 0; round < MAX_GRID_COLUMNS * 2; round++) {
    const gaps: Gap[] = [];
    lines.forEach((l, line) => {
      for (const f of l.fragments) {
        for (let k = 1; k < f.words.length; k++) {
          const a = f.words[k - 1];
          const b = f.words[k];
          if (!numericish(a.text) || numericish(b.text)) continue;
          const gap = { line, a: a.x1, b: b.x0, lo: a.x1 - EDGE_SLACK, hi: b.x0 + EDGE_SLACK };
          if (!rejected.some((x) => gap.lo <= x && x <= gap.hi)) gaps.push(gap);
        }
      }
    });
    const members = busiestPoint(gaps);
    if (!members.length) return;
    const edge = (Math.max(...members.map((g) => g.lo)) + Math.min(...members.map((g) => g.hi))) / 2;
    const memberLines = new Set(members.map((g) => g.line));
    const first = Math.min(...memberLines);
    const last = Math.max(...memberLines);
    const top = Math.max(0, first - 3);
    const bottom = Math.min(lines.length - 1, last + 3);
    const numberEnd = median(members.map((g) => g.a));
    const textStart = median(members.map((g) => g.b));

    // Nearby lines where the two cells are already separate and one of them sits on the edge.
    let numbersEndingHere = 0;
    let supporters = 0;
    for (let i = top; i <= bottom; i++) {
      if (memberLines.has(i)) continue;
      const endsHere = lines[i].fragments.some((f) => numericish(lastWord(f).text) && near(f.x1, numberEnd));
      if (endsHere) numbersEndingHere++;
      if (endsHere || lines[i].fragments.some((f) => near(f.x0, textStart))) supporters++;
    }

    // A line at or just above the first aligned row where the edge runs between two separate cells.
    let from = -1;
    for (let i = top; i <= last && from < 0; i++) {
      const fs = lines[i].fragments;
      if (fs.some((f, k) => k > 0 && fs[k - 1].x1 <= edge + EDGE_SLACK && f.x0 >= edge - EDGE_SLACK)) from = i;
    }
    let crossing = 0;
    if (from >= 0) {
      for (let i = Math.min(from, first); i <= last; i++) {
        if (lines[i].fragments.some((f) => f.words.some((w) => w.x0 < edge - CROSSING && w.x1 > edge + CROSSING))) crossing++;
      }
    }
    if (memberLines.size + supporters < MIN_ALIGNED_LINES || from < 0 || crossing > Math.floor(memberLines.size / 10)) {
      rejected.push(edge);
      continue;
    }

    for (let i = Math.min(from, first); i <= last; i++) {
      lines[i].fragments = lines[i].fragments.flatMap((f) => {
        const k = f.words.findIndex((w, j) => {
          if (j === 0) return false;
          const before = f.words[j - 1];
          if (before.x1 - EDGE_SLACK > edge || edge > w.x0 + EDGE_SLACK) return false;
          return !(numericish(before.text) && numericish(w.text)) || (numbersEndingHere >= 2 && near(before.x1, numberEnd));
        });
        if (k < 1) return [f];
        const left = f.words.slice(0, k);
        const right = f.words.slice(k);
        return [
          { x0: f.x0, x1: lastWord({ ...f, words: left }).x1, height: f.height, words: left },
          { x0: right[0].x0, x1: f.x1, height: f.height, words: right },
        ];
      });
    }
  }
}

/** The fragment count shared by the most lines; the larger count wins a tie. */
function commonFragmentCount(lines: Line[]): number {
  const tally = new Map<number, number>();
  for (const l of lines) tally.set(l.fragments.length, (tally.get(l.fragments.length) ?? 0) + 1);
  let best = 0;
  let bestLines = 0;
  for (const [count, n] of tally) {
    if (n > bestLines || (n === bestLines && count > best)) {
      best = count;
      bestLines = n;
    }
  }
  return best;
}

const overlaps = (f: { x0: number; x1: number }, c: Column) => f.x0 < c.x1 && f.x1 > c.x0;

/** Merges intervals that touch or overlap into the spans they cover together. */
function mergeSpans(spans: { x0: number; x1: number }[]): Column[] {
  const out: Column[] = [];
  for (const s of [...spans].sort((a, b) => a.x0 - b.x0)) {
    const last = out[out.length - 1];
    if (last && s.x0 <= last.x1) last.x1 = Math.max(last.x1, s.x1);
    else out.push({ x0: s.x0, x1: s.x1 });
  }
  return out;
}

/**
 * Works out the columns. Returns them left to right, plus, for a clean table, which column each
 * position in a model line (a line with the common fragment count) belongs to.
 */
function findColumns(lines: Line[]): { columns: Column[]; modelColumns: number[] | null; modelCount: number } {
  const tableLines = lines.filter((l) => l.fragments.length >= 2);
  const modelCount = commonFragmentCount(tableLines);
  const model = tableLines.filter((l) => l.fragments.length === modelCount);

  // In a clean table the n-th fragment of every model line is the n-th column.
  const byPosition: Column[] = Array.from({ length: modelCount }, (_, k) => ({
    x0: Math.min(...model.map((l) => l.fragments[k].x0)),
    x1: Math.max(...model.map((l) => l.fragments[k].x1)),
  }));
  const cleanTable = byPosition.every((c, k) => {
    const next = byPosition[k + 1];
    if (!next) return true;
    return c.x1 - next.x0 <= MAX_COLUMN_OVERLAP * Math.min(c.x1 - c.x0, next.x1 - next.x0);
  });
  // Otherwise the model lines do not share one set of columns; fall back to where their text sits.
  const base = cleanTable ? byPosition : mergeSpans(model.flatMap((l) => l.fragments));

  // Text of other table lines that sits where no column is gets a column of its own.
  const strays = tableLines.filter((l) => l.fragments.length !== modelCount).flatMap((l) => l.fragments).filter((f) => !base.some((c) => overlaps(f, c)));
  const extra = mergeSpans(strays).filter((s) => !base.some((c) => overlaps(s, c)));

  // A heading can sit apart from the cells under it (centred over right-aligned numbers, say). Such
  // a stray span belongs to the column next to it when no line has text in both.
  const sideBySide = (a: Column, b: Column) => tableLines.some((l) => l.fragments.some((f) => overlaps(f, a) && l.fragments.some((g) => g !== f && overlaps(g, b))));
  let pending = extra;
  for (let changed = true; changed && pending.length; ) {
    changed = false;
    for (const stray of pending) {
      const all = [...base, ...pending].sort((a, b) => a.x0 - b.x0);
      const i = all.indexOf(stray);
      const neighbours = [all[i - 1], all[i + 1]]
        .filter((c): c is Column => !!c && base.includes(c))
        .filter((c) => !sideBySide(stray, c))
        .sort((a, b) => Math.max(a.x0 - stray.x1, stray.x0 - a.x1) - Math.max(b.x0 - stray.x1, stray.x0 - b.x1));
      if (!neighbours.length) continue;
      neighbours[0].x0 = Math.min(neighbours[0].x0, stray.x0);
      neighbours[0].x1 = Math.max(neighbours[0].x1, stray.x1);
      pending = pending.filter((c) => c !== stray);
      changed = true;
      break;
    }
  }

  const columns = [...base, ...pending].sort((a, b) => a.x0 - b.x0);
  return { columns, modelColumns: cleanTable ? base.map((c) => columns.indexOf(c)) : null, modelCount };
}

/** The column a fragment belongs to: the one it overlaps, or the one its anchored edge falls in. */
function columnOf(f: Fragment, columns: Column[]): number {
  const hits = columns.map((c, i) => (overlaps(f, c) ? i : -1)).filter((i) => i >= 0);
  if (hits.length === 1) return hits[0];
  // Numbers are right-aligned, other text left-aligned, so that edge is the one that stays in place.
  const anchor = NUMBER_LIKE.test(textOf(f)) ? f.x1 - 0.01 : f.x0 + 0.01;
  for (let i = 0; i < columns.length - 1; i++) {
    if (anchor < (columns[i].x1 + columns[i + 1].x0) / 2) return i;
  }
  return columns.length - 1;
}

/** Turns the text runs of one page (or of several pages stacked top to bottom) into a grid of cells. */
export function runsToGrid(runs: PdfTextRun[]): Grid {
  const lines = groupLines(runs).slice(0, MAX_GRID_ROWS);
  if (!lines.length) return [];
  if (!lines.some((l) => l.fragments.length >= 2)) return lines.map((l) => [textOf(l.fragments[0])]);

  const { columns, modelColumns, modelCount } = findColumns(lines);
  const width = Math.min(columns.length, MAX_GRID_COLUMNS);
  return lines.map((line) => {
    const row: (string | null)[] = Array.from({ length: width }, () => null);
    line.fragments.forEach((f, k) => {
      const exact = modelColumns && line.fragments.length === modelCount ? modelColumns[k] : columnOf(f, columns);
      const col = Math.min(exact, width - 1);
      row[col] = row[col] === null ? textOf(f) : `${row[col]} ${textOf(f)}`;
    });
    return row;
  });
}
