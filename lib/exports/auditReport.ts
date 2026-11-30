import type { DraftComputation, FormulationDraft } from "../formulation/draft";
import { CALCULATION_ENGINE_VERSION, Finding } from "../calculations/engine";
import { NUTRIENTS, NutrientId } from "../nutrition/nutrients";
import { DV_ADULTS_2016 } from "../regulatory/fda/dailyValues";
import { FDA_RULESET_VERSION } from "../regulatory/fda/sources";
import { LABEL_SPEC } from "./nutritionFactsSvg";
import { ALLERGEN_SOURCE } from "../labeling/allergens";
import { dec } from "../decimal";

/**
 * Calculation audit report: a self-contained HTML document with enough detail for a qualified
 * reviewer to reproduce every number (inputs, sources, conversions, contributions, rounding rule
 * per value, rule versions, findings). Plain black-on-white styling; prints cleanly.
 */
const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fx = (v: string | null | undefined, dp = 6) => (v === null || v === undefined ? "unknown" : dec(v).toDecimalPlaces(dp).toString());

const STATUS_LABEL: Record<string, string> = {
  analytical: "Lab measured", supplier_declared: "Supplier declared", database_derived: "Database (USDA)", calculated: "Calculated",
  estimated: "ESTIMATE", explicit_zero: "Documented zero", below_detection_limit: "Below detection limit", trace: "Trace",
  unknown: "UNKNOWN", not_applicable: "Not applicable", missing: "MISSING",
};

function findingsTable(title: string, findings: Finding[]) {
  if (!findings.length) return `<h3>${esc(title)}</h3><p>None.</p>`;
  const order = { blocking: 0, warning: 1, info: 2 };
  return `<h3>${esc(title)}</h3><table><thead><tr><th>Severity</th><th>Code</th><th>Detail</th></tr></thead><tbody>${[...findings]
    .sort((a, b) => order[a.severity] - order[b.severity])
    .map((f) => `<tr><td>${esc(f.severity.toUpperCase())}</td><td><code>${esc(f.code)}</code></td><td>${esc(f.message)}</td></tr>`)
    .join("")}</tbody></table>`;
}

export function buildAuditReportHtml(d: FormulationDraft, c: DraftComputation, generatedAt = new Date()): string {
  const facts = c.facts;
  const calc = c.calculation;
  const blocking = [...c.findings, ...c.labelingFindings].some((f) => f.severity === "blocking");
  const status = d.isSample ? "SAMPLE DATA — fictional project, not for packaging" : blocking ? "DRAFT — unresolved blocking issues" : "Passed all implemented checks (see scope)";
  const nutrientIds = Object.keys(calc?.nutrients ?? {}) as NutrientId[];

  const ingredientRows = d.lines.map((l) => {
    const p = l.profile;
    return `<tr><td>${esc(l.name)}</td><td class="n">${esc(l.quantity)} ${esc(l.unit)}</td><td class="n">${fx(c.massG[l.lineId], 4)}</td><td class="n">${fx(c.formulaPercent[l.lineId], 4)}</td><td>${p ? esc(p.name) : "<b>UNMATCHED</b>"}</td><td>${p ? `${esc(p.id)} rev ${p.revision}` : ""}</td><td>${esc(p?.sourceNote ?? (p?.source === "usda" ? "USDA" : p ? "User-provided" : ""))}</td><td>${esc(p?.verification ?? "")}</td><td class="n">${esc(p?.densityGPerMl ?? "")}</td><td>${esc(p?.addedSugar ?? "")}</td></tr>`;
  }).join("");

  const contributionTables = nutrientIds.map((nid) => {
    const t = calc!.nutrients[nid];
    const rows = t.contributions.map((k) => {
      const v = d.lines.find((l) => l.lineId === k.lineId)?.profile?.nutrients[nid];
      return `<tr><td>${esc(k.name)}</td><td>${v ? `${esc(v.amount ?? "unknown")} ${NUTRIENTS[nid].unit} per ${esc(v.per.value)} ${esc(v.per.unit)}` : "none"}</td><td>${esc(STATUS_LABEL[k.status] ?? k.status)}</td><td class="n">${k.amount ? fx(k.amount.toString()) : "unknown"}</td></tr>`;
    }).join("");
    return `<h4>${esc(NUTRIENTS[nid].name)} (${NUTRIENTS[nid].unit})</h4><table><thead><tr><th>Ingredient</th><th>Source value</th><th>Status</th><th>Batch contribution</th></tr></thead><tbody>${rows}<tr class="total"><td colspan="3">Batch total${t.retainedFraction.eq(1) ? "" : ` × retention ${t.retainedFraction}`}</td><td class="n">${t.batchTotal ? fx(t.batchTotal.toString()) : `unknown (known part: ${fx(t.knownPartialTotal.toString())})`}</td></tr></tbody></table>`;
  }).join("");

  const nfRows = (facts?.rows ?? []).map((r) => `<tr><td>${esc(r.name)}</td><td class="n">${r.unroundedPerServing ? fx(r.unroundedPerServing.toString()) : "unknown"} ${esc(r.unit)}</td><td class="n">${esc(r.declared?.display ?? "—")}</td><td><code>${esc(r.declared?.ruleId ?? "")}</code> ${r.declared ? `21 CFR 101.9${esc(r.declared.paragraph)}` : ""}${r.declared?.reviewStatus === "needs_verification" ? " <b>(verify)</b>" : ""}</td><td class="n">${r.percentDv ? `${fx(r.percentDv.unrounded.toString(), 4)}% → ${r.percentDv.declared}%` : ""}</td><td class="n">${r.perContainerUnrounded ? fx(r.perContainerUnrounded.toString(), 4) : "—"}</td><td class="n">${r.per100mlUnrounded ? fx(r.per100mlUnrounded.toString(), 4) : "—"}</td></tr>`).join("");

  const dvRows = Object.entries(DV_ADULTS_2016.values).map(([k, v]) => `<tr><td>${esc(NUTRIENTS[k as NutrientId].name)}</td><td class="n">${esc(v!.amount)} ${NUTRIENTS[k as NutrientId].unit}</td></tr>`).join("");
  const s = facts?.serving;

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Calculation report: ${esc(d.productName || "Untitled")}</title>
<style>
body{font:13px/1.45 Helvetica,Arial,sans-serif;color:#000;background:#fff;margin:24px;max-width:1100px}
h1{font-size:20px;margin:0 0 4px}h2{font-size:16px;margin:28px 0 8px;border-bottom:2px solid #000;padding-bottom:2px}h3{font-size:14px;margin:16px 0 6px}h4{font-size:13px;margin:12px 0 4px}
table{border-collapse:collapse;width:100%;margin:4px 0 8px}th,td{border:1px solid #999;padding:3px 6px;text-align:left;vertical-align:top}th{background:#eee}td.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
tr.total td{font-weight:bold}.status{border:2px solid #000;padding:6px 10px;display:inline-block;font-weight:bold;margin:8px 0}code{font-size:12px}
dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 12px}dt{font-weight:bold}
@media print{body{margin:0}h2{break-after:avoid}table{break-inside:auto}}
</style></head><body>
<h1>Calculation report — ${esc(d.productName || "Untitled beverage")}</h1>
<div class="status">${esc(status)}</div>
<p>This report documents how the declared values were derived. It is not an FDA approval or a guarantee of regulatory compliance. ${esc(facts?.scopeStatement ?? "")}</p>
<h2>1. Identification</h2><dl>
<dt>Product</dt><dd>${esc(d.productName)}</dd><dt>Brand / client</dt><dd>${esc(d.brand || "—")}</dd><dt>SKU</dt><dd>${esc(d.sku || "—")}</dd><dt>Category</dt><dd>${esc(d.category)}</dd>
<dt>Formulation id</dt><dd>${esc(d.id)}</dd><dt>Saved revision</dt><dd>${d.history.length ? `Rev ${d.history.at(-1)!.revision} (${esc(d.history.at(-1)!.savedAt)}); report reflects the current working copy` : "No saved revision; report reflects the current working copy"}</dd>
<dt>Generated</dt><dd>${esc(generatedAt.toISOString())}</dd><dt>Calculation engine</dt><dd>${esc(CALCULATION_ENGINE_VERSION)}</dd><dt>FDA ruleset</dt><dd>${esc(FDA_RULESET_VERSION)}</dd>
<dt>Daily Values</dt><dd>${esc(DV_ADULTS_2016.id)} (adults and children 4+)</dd><dt>Energy method</dt><dd>${esc(d.energyMethod)}${facts ? ` — ${esc(Object.entries(facts.energy.breakdown).map(([k, v]) => `${k} ${fx(v, 4)} kcal`).join(", "))}` : ""}</dd>
<dt>Label typography spec</dt><dd>${esc(LABEL_SPEC.source)} (${esc(LABEL_SPEC.reviewStatus)})</dd></dl>
<h2>2. Batch, yield and serving</h2><dl>
<dt>Finished batch yield</dt><dd>${esc(d.finishedYield.value)} ${esc(d.finishedYield.unit)} (${esc(d.finishedYield.kind)})</dd>
<dt>Finished density</dt><dd>${esc(d.finishedYield.finishedDensityGPerMl || "not provided")} g/mL</dd>
<dt>Sum of ingredient masses</dt><dd>${calc ? `${fx(calc.totalIngredientMassG.toString(), 3)} g` : "—"}</dd>
<dt>Finished volume used</dt><dd>${calc?.finishedVolumeMl ? `${fx(calc.finishedVolumeMl.toString(), 3)} mL` : "—"}</dd>
<dt>Container</dt><dd>${esc(d.container.value)} ${esc(d.container.unit)} (${esc(d.container.type)})</dd>
<dt>Serving determination</dt><dd>${s ? `${esc(s.kind)}: container ${fx(s.containerMl.toString(), 3)} mL = ${fx(s.percentOfRacc.toString(), 2)}% of RACC ${s.raccMl} mL; serving ${fx(s.servingMl.toString(), 3)} mL. Rule: ${esc(s.rule)}` : "—"}</dd>
<dt>Serving size declared</dt><dd>${esc(facts?.servingSizeText ?? "—")}; servings per container ${esc(facts?.servingsPerContainerText ?? "—")}</dd></dl>
<h2>3. Ingredients and data sources</h2>
<table><thead><tr><th>Line</th><th>Quantity</th><th>Mass (g)</th><th>% by mass</th><th>Matched ingredient</th><th>Version</th><th>Source</th><th>Verification</th><th>Density g/mL</th><th>Added sugar class</th></tr></thead><tbody>${ingredientRows}</tbody></table>
<h2>4. Nutrient contributions (batch)</h2>
<p>Contribution = ingredient mass × nutrient concentration. Unknown values are never treated as zero; a nutrient with any unknown contribution has no batch total.</p>
${contributionTables || "<p>No calculation available.</p>"}
<h2>5. Declared values</h2>
<p>Per-serving amount = batch total ÷ finished volume × serving volume. %DV uses the unrounded amount (21 CFR 101.9(d)(7)(ii)).</p>
<table><thead><tr><th>Nutrient</th><th>Unrounded / serving</th><th>Declared</th><th>Rounding rule</th><th>% DV</th><th>Per container</th><th>Per 100 mL</th></tr></thead><tbody>${nfRows}</tbody></table>
<h3>Daily Values used</h3><table><tbody>${dvRows}</tbody></table>
<h2>6. Ingredient statement and allergens</h2>
<p><b>Generated:</b> ${esc(c.statement.text ?? "not available")}</p>
${d.labeling?.statementOverride ? `<p><b>Used on label (edited by hand):</b> ${esc(d.labeling.statementOverride)}</p>` : ""}
${c.statement.excluded.length ? `<p><b>Excluded:</b> ${c.statement.excluded.map((e) => `${esc(e.name)} — ${esc(e.reason)}`).join("; ")}</p>` : ""}
<p><b>Allergen declaration:</b> ${esc(c.allergens.statement ?? "No major allergens declared by the ingredient records.")}</p>
${c.allergens.unknown.length ? `<p><b>Allergen status unknown:</b> ${c.allergens.unknown.map((u) => `${esc(u.name)} (${esc(u.allergens.join(", "))})`).join("; ")}</p>` : ""}
<p>Sources: ${esc(c.statement.sources.join(", "))}; ${esc(ALLERGEN_SOURCE)}. Precautionary allergen statements are not generated.</p>
<h2>7. Findings</h2>
${findingsTable("Nutrition Facts", c.findings)}
${findingsTable("Ingredient statement and allergens", c.labelingFindings)}
</body></html>`;
}
