import { NutritionFactsResult, NutritionFactsRow } from "../regulatory/fda/nutritionFacts";
import { NutrientId } from "../nutrition/nutrients";
import { ReviewStatus } from "../regulatory/fda/sources";

/**
 * Deterministic SVG renderer for the FDA standard vertical Nutrition Facts label.
 *
 * - Consumes the validated NutritionFactsResult; it does no nutrition arithmetic.
 * - Black on white only, Helvetica/Arial; never inherits application branding.
 * - All geometry is in points (1/72 in); the SVG carries its physical size in inches.
 * - Missing values render as "?" and force the draft band. A draft band sits outside the panel.
 *
 * Typography and rule weights follow 21 CFR 101.9(d) and the FDA sample graphics for the
 * standard vertical format (Appendix B to Part 101). The specific point sizes below were
 * encoded from the developer's reading and are marked needs_verification until a reviewer
 * checks them against the current regulation and FDA graphic.
 */
export const LABEL_SPEC = {
  reviewStatus: "needs_verification" as ReviewStatus,
  source: "21 CFR 101.9(d)(1)–(d)(12); Appendix B to Part 101",
  font: "Helvetica, Arial, 'Liberation Sans', Arimo, sans-serif",
  minTitlePt: 16,
  servingsPt: 10,
  servingSizePt: 10,
  amountPerServingPt: 6,
  caloriesLabelPt: 16,
  caloriesValuePt: 22,
  dvHeaderPt: 6,
  nutrientPt: 8,
  footnotePt: 6,
  thickBarPt: 7,
  mediumBarPt: 4,
  hairlinePt: 0.25,
  borderPt: 1,
  paddingPt: 3,
  indentPt: 8,
  minNutrientLeadingPt: 1,
} as const;

/** Narrowest panel this renderer lays out without overlapping text. */
export const MIN_WIDTH_IN = 2;

export const FOOTNOTE =
  "* The % Daily Value (DV) tells you how much a nutrient in a serving of food contributes to a daily diet. 2,000 calories a day is used for general nutrition advice.";

export interface LabelRenderOptions {
  widthIn: number;
  /** Adds a band above the panel (outside the artwork) stating the label is a draft. */
  draftNote?: string | null;
}

export interface RenderedLabel {
  svg: string;
  widthPt: number;
  heightPt: number;
  panelHeightPt: number;
  missingValues: boolean;
  errors: string[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const n = (v: number) => Number(v.toFixed(3)).toString();

/** Average Helvetica glyph advance as a fraction of the font size, used only for wrapping and fit. */
const AVG_ADVANCE = 0.5;
const BOLD_ADVANCE = 0.56;
const estWidth = (t: string, pt: number, bold = false) => t.length * pt * (bold ? BOLD_ADVANCE : AVG_ADVANCE);

function amountText(row: NutritionFactsRow | undefined): { text: string; missing: boolean } {
  if (!row || !row.declared) return { text: "?", missing: true };
  const unit = row.unit === "kcal" ? "" : row.unit;
  const d = row.declared.display;
  if (d.startsWith("less than")) return { text: `Less than ${d.replace("less than ", "")}${unit}`, missing: false };
  return { text: `${d}${unit}`, missing: false };
}

function dvText(row: NutritionFactsRow | undefined): string {
  if (!row || !row.percentDv) return "";
  return `${row.percentDv.declared.toString()}%`;
}

function wrap(text: string, maxWidthPt: number, sizePt: number): string[] {
  const maxChars = Math.max(10, Math.floor(maxWidthPt / (sizePt * AVG_ADVANCE)));
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    if ((cur ? cur.length + 1 : 0) + w.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  return lines;
}

type Line =
  | { kind: "nutrient"; label: string; bold: boolean; indent: number; value: string; dv: string; italicPrefix?: string; prefix?: string }
  | { kind: "bar"; weight: number };

export function renderNutritionFactsSvg(facts: NutritionFactsResult, opts: LabelRenderOptions): RenderedLabel {
  const S = LABEL_SPEC;
  const errors: string[] = [];
  const W = opts.widthIn * 72;
  const pad = S.paddingPt + S.borderPt;
  const inner = W - pad * 2;
  const row = (id: NutrientId) => facts.rows.find((r) => r.nutrientId === id);

  let missing = false;
  const amt = (id: NutrientId) => {
    const a = amountText(row(id));
    if (a.missing) missing = true;
    return a.text;
  };

  // Title spans the full width (it must be the largest type on the label, 101.9(d)(1)(iv)).
  // Its natural size is capped; on narrow panels the glyphs are condensed with textLength.
  const title = "Nutrition Facts";
  const titlePt = Math.max(S.minTitlePt, Math.min(inner / (title.length * BOLD_ADVANCE), 33));
  if (opts.widthIn < MIN_WIDTH_IN) {
    errors.push(`A ${opts.widthIn} in panel is too narrow for the standard vertical format in this renderer (minimum ${MIN_WIDTH_IN} in). Formats for small packages are not supported yet.`);
  }
  const parts: string[] = [];
  let y = pad;
  const text = (x: number, baseline: number, size: number, content: string, extra = "") =>
    parts.push(`<text x="${n(x)}" y="${n(baseline)}" font-size="${n(size)}"${extra}>${content}</text>`);
  const bar = (weight: number) => {
    parts.push(`<rect x="${n(pad)}" y="${n(y)}" width="${n(inner)}" height="${n(weight)}" fill="#000"/>`);
    y += weight;
  };

  // Title
  y += titlePt * 0.92;
  text(pad, y, titlePt, esc(title), ` font-weight="900" textLength="${n(inner)}" lengthAdjust="spacingAndGlyphs"`);
  y += titlePt * 0.12;
  parts.push(`<rect x="${n(pad)}" y="${n(y)}" width="${n(inner)}" height="${n(S.hairlinePt)}" fill="#000"/>`);
  y += S.hairlinePt;

  // Servings
  y += S.servingsPt * 1.15;
  text(pad, y, S.servingsPt, `${esc(facts.servingsPerContainerText)} serving${facts.servingsPerContainerText === "1" ? "" : "s"} per container`);
  y += S.servingSizePt * 1.2;
  const servingValue = facts.servingSizeText.replace(/ mL\)/, "mL)");
  text(pad, y, S.servingSizePt, "Serving size", ` font-weight="700"`);
  // Long serving sizes move to their own line rather than overlap the label.
  if (estWidth("Serving size ", S.servingSizePt, true) + estWidth(servingValue, S.servingSizePt, true) > inner) y += S.servingSizePt * 1.15;
  text(W - pad, y, S.servingSizePt, esc(servingValue), ` font-weight="700" text-anchor="end"`);
  y += S.servingSizePt * 0.3;
  bar(S.thickBarPt);

  // Calories
  y += S.amountPerServingPt * 1.25;
  text(pad, y, S.amountPerServingPt, "Amount per serving", ` font-weight="700"`);
  y += S.caloriesValuePt * 0.95;
  text(pad, y, S.caloriesLabelPt, "Calories", ` font-weight="900"`);
  text(W - pad, y, S.caloriesValuePt, esc(amt("energy")), ` font-weight="900" text-anchor="end"`);
  y += S.caloriesValuePt * 0.15;
  bar(S.mediumBarPt);

  // %DV header
  y += S.dvHeaderPt * 1.3;
  text(W - pad, y, S.dvHeaderPt, "% Daily Value*", ` font-weight="700" text-anchor="end"`);
  y += S.dvHeaderPt * 0.35;
  parts.push(`<rect x="${n(pad)}" y="${n(y)}" width="${n(inner)}" height="${n(S.hairlinePt)}" fill="#000"/>`);
  y += S.hairlinePt;

  const lines: Line[] = [
    { kind: "nutrient", label: "Total Fat", bold: true, indent: 0, value: amt("total_fat"), dv: dvText(row("total_fat")) },
    { kind: "nutrient", label: "Saturated Fat", bold: false, indent: 1, value: amt("saturated_fat"), dv: dvText(row("saturated_fat")) },
    { kind: "nutrient", label: " Fat", italicPrefix: "Trans", bold: false, indent: 1, value: amt("trans_fat"), dv: "" },
    { kind: "nutrient", label: "Cholesterol", bold: true, indent: 0, value: amt("cholesterol"), dv: dvText(row("cholesterol")) },
    { kind: "nutrient", label: "Sodium", bold: true, indent: 0, value: amt("sodium"), dv: dvText(row("sodium")) },
    { kind: "nutrient", label: "Total Carbohydrate", bold: true, indent: 0, value: amt("total_carbohydrate"), dv: dvText(row("total_carbohydrate")) },
    { kind: "nutrient", label: "Dietary Fiber", bold: false, indent: 1, value: amt("dietary_fiber"), dv: dvText(row("dietary_fiber")) },
    { kind: "nutrient", label: "Total Sugars", bold: false, indent: 1, value: amt("total_sugars"), dv: "" },
    { kind: "nutrient", label: "Added Sugars", prefix: "Includes ", bold: false, indent: 2, value: amt("added_sugars"), dv: dvText(row("added_sugars")) },
    { kind: "nutrient", label: "Protein", bold: true, indent: 0, value: amt("protein"), dv: "" },
    { kind: "bar", weight: S.thickBarPt },
    { kind: "nutrient", label: "Vitamin D", bold: false, indent: 0, value: amt("vitamin_d"), dv: dvText(row("vitamin_d")) },
    { kind: "nutrient", label: "Calcium", bold: false, indent: 0, value: amt("calcium"), dv: dvText(row("calcium")) },
    { kind: "nutrient", label: "Iron", bold: false, indent: 0, value: amt("iron"), dv: dvText(row("iron")) },
    { kind: "nutrient", label: "Potassium", bold: false, indent: 0, value: amt("potassium"), dv: dvText(row("potassium")) },
    { kind: "bar", weight: S.mediumBarPt },
  ];

  const lineHeight = S.nutrientPt + 2 * S.minNutrientLeadingPt + 1.5;
  lines.forEach((l, i) => {
    if (l.kind === "bar") {
      bar(l.weight);
      return;
    }
    y += lineHeight - S.nutrientPt * 0.28;
    const x = pad + l.indent * S.indentPt;
    // "Includes Xg Added Sugars" puts the amount before the nutrient name.
    const body = l.prefix
      ? `${esc(l.prefix)}${esc(l.value)} ${esc(l.label)}`
      : `${l.italicPrefix ? `<tspan font-style="italic">${esc(l.italicPrefix)}</tspan>` : ""}<tspan${l.bold ? ` font-weight="700"` : ""}>${esc(l.label)}</tspan> ${esc(l.value)}`;
    text(x, y, S.nutrientPt, body);
    const plain = l.prefix ? `${l.prefix}${l.value} ${l.label}` : `${l.italicPrefix ?? ""}${l.label} ${l.value}`;
    if (x - pad + estWidth(plain, S.nutrientPt, l.bold) + (l.dv ? estWidth(` ${l.dv}`, S.nutrientPt, true) : 0) > inner) {
      errors.push(`"${plain.trim()}" does not fit on one line at ${opts.widthIn} in. Use a wider panel.`);
    }
    if (l.dv) text(W - pad, y, S.nutrientPt, esc(l.dv), ` font-weight="700" text-anchor="end"`);
    y += S.nutrientPt * 0.28;
    const next = lines[i + 1];
    if (next && next.kind === "nutrient") {
      // Hairlines under indented "Includes" line span from its indent, matching FDA graphics.
      const hx = next.indent > 0 ? pad + S.indentPt * Math.min(next.indent, 1) : pad;
      parts.push(`<rect x="${n(hx)}" y="${n(y)}" width="${n(W - pad - hx)}" height="${n(S.hairlinePt)}" fill="#000"/>`);
      y += S.hairlinePt;
    }
  });

  // Footnote
  y += 2;
  for (const f of wrap(FOOTNOTE, inner, S.footnotePt)) {
    y += S.footnotePt * 1.2;
    text(pad, y, S.footnotePt, esc(f));
  }
  y += pad;
  const panelH = y;

  const draftNote = missing ? opts.draftNote ?? "DRAFT: missing values shown as ?" : opts.draftNote;
  const bandH = draftNote ? 16 : 0;
  const H = panelH + bandH;
  const band = draftNote
    ? `<g><rect x="0" y="0" width="${n(W)}" height="${n(bandH - 3)}" fill="#fff" stroke="#000" stroke-width="0.5" stroke-dasharray="2 2"/><text x="${n(W / 2)}" y="${n(bandH - 6.5)}" font-size="6.5" font-weight="700" text-anchor="middle">${esc(draftNote.toUpperCase())}</text></g>`
    : "";

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${n(W / 72)}in" height="${n(H / 72)}in" viewBox="0 0 ${n(W)} ${n(H)}" font-family="${esc(S.font)}" fill="#000" role="img" aria-label="Nutrition Facts label">`,
    band,
    `<g transform="translate(0 ${n(bandH)})">`,
    `<rect x="${n(S.borderPt / 2)}" y="${n(S.borderPt / 2)}" width="${n(W - S.borderPt)}" height="${n(panelH - S.borderPt)}" fill="#fff" stroke="#000" stroke-width="${n(S.borderPt)}"/>`,
    ...parts,
    `</g>`,
    `</svg>`,
  ].join("");

  return { svg, widthPt: W, heightPt: H, panelHeightPt: panelH, missingValues: missing, errors };
}
