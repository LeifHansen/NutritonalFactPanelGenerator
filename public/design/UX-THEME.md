# UX design brief — Modern Food Science Studio

## Product intent
A web-first workspace for commercial ready-to-drink beverage formulation and Nutrition Facts panel preparation. Simple enough for a first-time operator, rigorous enough for a manufacturer. The supplied visual reference is the creative starting point; use it for composition and mood, not literal reproduction. The exact palette below is a proposed design direction, not a sampled palette.

## Visual language
Combine editorial food packaging, a laboratory notebook and modern productivity software. Warm off-white canvas, dark ink, restrained botanical green, subtle fine rules, generous whitespace and highly legible data. Avoid gradients, excessive cards, glassmorphism, decorative charts and generic stock imagery. Keep the actual label black on white and independent of the app theme.

| Token | Value | Purpose |
|---|---|---|
| canvas | #F5F4EE | workspace background |
| surface | #FFFFFF | form and preview |
| ink | #172822 | primary text |
| muted | #52635B | secondary text |
| border | #D6DDD4 | fine rules |
| primary | #245B43 | main action |
| accent | #DCEBCE | subtle selection |
| warning | #8A4B08 | review required |
| danger | #A32626 | blocking error |
| focus | #2465C5 | keyboard focus |

Use system sans or locally hosted Inter; tabular numerals for quantities; compact uppercase eyebrow labels only where useful. Headings 32/24/18px; body 15–16px; table text 14px. Spacing scale 4,8,12,16,24,32,48,64px. Radius 8px for inputs and 12px for panels; subtle shadow only for elevated overlays. Use icons with text labels.

## Information architecture
- Projects: searchable SKUs, status, last edited, duplicate, archive.
- Recipe editor: import CSV/XLSX or enter ingredients; map columns and units, confirm mapping before saving.
- Ingredient library: search free data sources such as USDA FoodData Central and enter supplier specifications manually; show nutrient basis, provenance, date, missing values and overrides.
- Serving and package: batch yield, finished volume, density if needed, package size, serving size, servings per container, jurisdiction and product category.
- Review: show validation errors, warnings, assumptions, source coverage, applicable rule version and unresolved questions.
- Export: print preview, SVG/PDF/PNG where supported, and calculation audit report. Keep export label separate from UI typography.

## Core desktop layout
A 64px header with product name, project title, save state and export action. Collapsible 224px navigation or narrow rail; main editor with an adjustable right preview pane (roughly 60:40). Top of editor shows workflow stages Recipe → Serving → Review → Export; never lock navigation unnecessarily. Ingredient table includes ingredient, amount, unit, nutrient source, source status and actions. Sticky summary shows total batch quantity, calculated yield and missing data. Preview pane includes actual label, scale controls, serving/package view and a short validation summary. On mobile use a single column with Editor/Preview toggle and sticky primary action. At 320px avoid page-level horizontal scrolling; allow table-local scroll.

## Interaction principles
Progressive disclosure: show core workflow before advanced options. Autosave with explicit saving/saved/error status, undo deletion, confirmation for destructive actions. Inline unit conversion previews, keyboard-friendly table editing, accessible focus, error text linked to fields, screen-reader announcements for save and validation. No color-only status. Prefer WCAG 2.2 AA contrast, 44px touch targets, reduced-motion support. Distinguish unknown from measured zero. Never silently fill missing nutrition values. Preserve full precision in calculations and apply rounding only in rule-driven label presentation. Keep sources and user overrides auditable.

## Future regulated products
Use product-type and jurisdiction configuration, not hard-coded state-specific promises. Reserve extension points for alcohol, hemp-derived THC and regulated cannabis. Do not display unsupported formats as available. A preview is not a legal certification. Show supported rules, effective dates, limitations and manual review requirements; keep specialized disclosures separate from Nutrition Facts when appropriate. No sensitive formula data in public assets.

## Acceptance criteria
Responsive at 320, 768, 1024 and 1440px; keyboard workflow from import through export; accessible labels and states; no fabricated sources or compliance guarantees; label preview and print export match the configured rules; missing data clearly blocks or flags export according to the validated policy; test empty/loading/error/success/offline states and very long ingredient names. Use free data sources initially and no paid design dependencies.
