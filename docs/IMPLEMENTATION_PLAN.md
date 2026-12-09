# Nutritional Fact Panel Generator — Phase 1 Implementation Plan

Scope: the Phase 1 Core MVP from the master spec (§29, §33). Alcohol, hemp and cannabis modules are designed for (module ids, rule structure) but not built. Calculation correctness and FDA rule sourcing take priority over breadth.

Positioning to design toward: **Batch Sheet to Label** and **Intelligent Ingredient Library** first; **Multi-Jurisdiction Compliance** later as the premium extension.

## 1. Architecture

A modular monolith in one Next.js (App Router, TypeScript) app, self-hostable with Docker Compose + PostgreSQL.

| Layer | Location | Notes |
|---|---|---|
| Units and decimal math | `lib/units`, `lib/decimal.ts` | Decimal.js only; exact US customary constants; mass oz ≠ fl oz; imperial rejected |
| Calculation engine | `lib/calculations` | Pure TS, no DB/UI imports, versioned (`CALCULATION_ENGINE_VERSION`) |
| FDA rules module | `lib/regulatory/fda` | Rounding, DVs, RACC, serving size, calories, panel assembly; every rule cites 21 CFR and carries a review status |
| Data access | `database/schema` (Drizzle) | UUIDs, `numeric` for all quantities, immutable snapshots |
| Services | `services/usda`, `services/imports` | Server-only; USDA key never reaches the browser |
| Rendering | `lib/exports`, `templates/nutrition-facts` | Deterministic SVG layout engine → PDF (PDFKit/svg-to-pdfkit) and PNG (resvg) |
| UI | `app/`, `components/` | Five-step workflow, shadcn/ui, Lucide |

The same engine runs on the server for saved results and in the browser for the live preview, imported from one module so logic is never duplicated.

## 2. Five-step workflow (from Leif's UX concept)

1. **Import**: upload XLSX, CSV or a text PDF, or paste/enter manually; product name, category, batch yield, container.
2. **Ingredients**: spreadsheet-style table (Ingredient, Quantity, Unit, Weight, Formula %, Source, Status) with ranked match suggestions; ambiguous matches never auto-confirmed.
3. **Packaging**: container type and preset volumes, exact fill volume; serving size determined by RACC logic.
4. **Review**: unrounded vs declared values, %DV, per serving / container / 100 mL / 100 g, data coverage ("5/6 ingredients complete"), blocking issues explained in plain language.
5. **Export**: NFP (SVG/PDF/PNG 300/600 DPI), ingredient statement, allergens, calculation report. Final export disabled until blocking issues are resolved; draft export watermarked outside the panel.

Left side shows the table; right side shows the live label preview, coverage meter and blocking banner, as in the concept.

## 3. Data sources (priority order from Leif)

| Resource | Use in Phase 1 |
|---|---|
| USDA FoodData Central API + bulk downloads | Curated beverage seed set (sugars, juices/concentrates, acids, salts, dairy/plant bases, coffee/tea), on-demand lookup with local cache, 1,000 req/h limit with backoff |
| 21 CFR Part 101 + FDA labeling guidance | Hand-encoded rules with citation, binding/nonbinding flag, review status |
| eCFR API | Source-hash snapshots of 101.9 / 101.12 so rule drift is detectable (monitoring UI is Phase 4) |
| Federal Register API | Not used for activation; Phase 4 |
| Supplier specs | Manual entry against the ingredient record in Phase 1; document upload/extraction Phase 2 |

USDA does not report added sugars for Foundation/SR Legacy foods, so added-sugar classification is an explicit ingredient attribute that starts as "not classified" (review required).

## 4. Build order (spec §34)

| # | Step | Status |
|---|---|---|
| 1 | This plan | done |
| 2 | Architecture + scaffold | done (Next.js 15, Tailwind, Drizzle, Vitest) |
| 3 | DB schema + migrations | done (Drizzle migrations, Docker Compose for local Postgres) |
| 4–5 | Calculation engine + unit tests | done |
| 10 | FDA rounding, DVs, RACC, serving size, calories | first version done; items marked for verification below |
| 6–7 | USDA service, cache, curated seed | service + cache done; curated seed pending (needs live USDA access) |
| 8 | XLSX/CSV import with column mapping and preview | done |
| 8b | PDF batch sheet import (text PDFs; tables rebuilt from text positions, same mapping and preview) | done |
| 8c | Optional AI reading of PDFs (scans, messy tables) through Google Gemini, opt-in per file, transcription only | done; not yet run against the live service |
| 9 | Formulation editor (five-step UI) | done (saved to the organization's database with autosave) |
| 11 | SVG Nutrition Facts renderer + PDF/PNG export | done |
| 12 | Ingredient statement, allergens, calculation report | done |
| 13 | Accounts + org-scoped access | done with built-in email and password sessions (not Auth.js) and organization filters in the repository layer; Postgres RLS not added |
| 14–16 | Responsive UX, Playwright e2e, deployment docs | done |

## 5. Regulatory items needing qualified review

Nothing here is invented; where I was not certain of the current text, the rule is encoded but marked `needs_verification` and surfaces as a warning in the app.

- **Vitamin/mineral absolute rounding** (vit D 0.1 mcg, Ca 10 mg, Fe 0.1 mg, K 10 mg): confirm against current 101.9(c)(8).
- **RACC rows** for juices (240 mL) and milk-based drinks (240 mL), and the category mapping for energy, functional, tea, coffee, plant-based: confirm against 101.12(b) Table 2.
- **Dual-column exemptions** in 101.9(e)(6)(ii) are not modelled; 200–300% RACC containers are blocked from final export until Phase 2.
- **Rounding tie convention** (exactly halfway values round up).
- **Calorie methods**: only general 4/4/9 factors and "sum of ingredient energy" are implemented; allulose at 0.4 kcal/g follows nonbinding FDA guidance; sugar alcohols block final export.
- **Protein %DV** is never computed (requires PDCAAS).

## 6. Decisions I made (easy to change)

- Drizzle over Prisma (lighter, SQL-first, plays well with RLS).
- Auth.js with Postgres adapter over Supabase Auth, so self-hosting needs only Postgres.
- %DV computed from the unrounded amount (permitted by 101.9(d)(7)(ii)); the choice is recorded per result.
- Single-serving containers labelled "1 can (355 mL)"; multi-serving uses "12 fl oz (360 mL)" with 1 fl oz = 30 mL per 101.9(b)(5)(viii).

## 7. Future modules (designed, not built)

Compliance module ids (`FDA_CONVENTIONAL_FOOD`, `TTB_ALCOHOL`, `US_HEMP_CANNABINOID`, …) and the rule record shape from spec §16 are reserved; regulated categories appear in the category picker as "in development" and cannot be selected.
