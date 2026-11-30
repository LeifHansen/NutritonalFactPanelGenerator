# UX design brief — Fruit Stand Modern

## Product intent
A web-first workspace for commercial ready-to-drink beverage formulation and Nutrition Facts panel preparation. Simple enough for a first-time operator, rigorous enough for a manufacturer. The supplied visual reference is the creative starting point; use it for composition and mood, not literal reproduction. The exact palette below is a proposed design direction, not a sampled palette.

## Visual language
The approved visual direction is the colorful Fruit Stand Modern concept: a blueberry-blue retro crate-label hero, inset lemon-yellow keyline, cream editorial serif lettering, flat yellow citrus and red cherry illustrations with green leaves, and three bright workflow tiles. Treat this as the visual anchor, not merely a palette suggestion. Combine mid-century produce branding with modern food science software. Use original fruit silhouettes, sticker-like shapes, crisp outlines and playful display typography. Keep working forms clean and the exported label strictly independent of the app theme.

| Token | Value | Purpose |
|---|---|---|
| canvas | #FFF5DF | vanilla cream workspace |
| surface | #FFFFFF | forms and label preview |
| ink | #202B35 | primary text |
| muted | #58616C | secondary text |
| border | #D9CDB5 | fine rules |
| primary | #244BA8 | blueberry blue navigation and primary actions |
| yellow | #FFD43B | lemon yellow accents, formulate tile |
| red | #E63B35 | cherry red accents, validate tile |
| green | #327848 | orchard green botanical accents |
| warning | #805000 | review required |
| danger | #A32626 | blocking error |
| focus | #244BA8 | keyboard focus |

Use a bold editorial serif (Georgia fallback, or an appropriately licensed locally hosted display font) for marketing headlines and friendly section titles; use system sans or Inter for controls, tables and body. Use tabular numerals for quantities. Headings 36/28/20px; body 15–16px; table text 14px. Spacing 4,8,12,16,24,32,48,64px. Radius 8px for controls and 12px for panels. Use confident outlines, offset sticker shapes, and restrained halftone or paper texture only in decorative areas. No gradients, glassmorphism or busy backgrounds.

### Approved hero and workflow treatment
A cobalt/blueberry blue rectangular hero with a thin inset yellow border, cream serif headline “Good things are brewing.”, small yellow uppercase kicker “FRESH FROM THE FORMULA”, and footer “FORMULATE • VALIDATE • LABEL”. Position a flat citrus circle and red cherry with green leaves on the right. Below it, three workflow tiles: lemon yellow with dark text and flask icon (Formulate), cherry red with high-contrast text and scan icon (Validate), blueberry blue with white text and download icon (Export). Verify actual foreground/background contrast; darken red for white text if required. These tiles navigate to real workflow stages, not decorative dead ends. On mobile stack or wrap without clipping. Use the hero on landing/dashboard and empty project views, not repeatedly inside dense editing screens.

### Brand personality
Friendly, confident, craft beverage-inspired. Use short copy such as “Fresh from the formula”, “Start a new batch”, “Your label is taking shape” and “Ready for review”. Avoid jokes in validation warnings or claims of regulatory approval. Add tasteful original fruit-sticker icons for ingredient categories and a small celebratory illustration on successful export; keep motion optional and respect reduced motion. The functional editor stays calm, with cream canvas, white tables, blue active states and small yellow/red accents. Reserve explicit semantic colors and text for errors and warnings; decorative red is not an error signal. Keep the Nutrition Facts panel and print output black on white according to verified rules.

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
