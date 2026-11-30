# Coding agent prompt — implement Modern Food Science Studio

Act as a senior product designer and frontend engineer. Read public/design/UX-THEME.md first. Build a polished, commercially useful responsive Nutrition Facts panel generator for ready-to-drink beverages. The repository is initially minimal; inspect the current tree before choosing or changing any framework. Preserve existing functionality and domain logic if present. If no stack exists, use React + TypeScript + Vite, CSS custom properties, accessible native controls and a small set of reusable components. Do not introduce paid libraries, APIs or services.

## Deliverables
1. Create a coherent design system: tokens, global typography, layout primitives, buttons, inputs, selects, status chips, dialogs, tabs, data tables, alerts, empty states, skeletons and accessible tooltips. Use the design brief's proposed palette; if the original visual reference becomes available, reconcile colors and composition with it rather than copying an unrelated brand. Avoid generic dashboard clutter.
2. Create a project workspace and new-project flow; product name, SKU, product type and jurisdiction. Default to conventional US beverage workflow. Clearly mark unsupported jurisdictions and product types as unavailable or planned, not compliant.
3. Create batch import with drag/drop, sample template, column mapping, unit normalization, validation and a confirmation step. Manual recipe input must work without uploading a file. Include ingredient search and manual specification editor. Use normalized nutrient data with source identifier, basis, retrieved date, missing-value semantics and explicit overrides. Free public data integrations must be server-proxied where secrets are required; never expose API keys. Do not invent nutrient values.
4. Build a responsive split workspace with recipe/serving/review stages and live label preview, an editable ingredient table, persistent batch summary and clear save state. Use a dedicated print label renderer independent of app styling. Label rendering must consume validated calculation results rather than duplicating nutrition arithmetic in UI components.
5. Show serving and container settings, finished batch yield, density as needed, per-serving and per-container calculated values, units and source provenance. Do not treat missing as zero or volume as mass without a valid conversion. Distinguish measured data, supplier data, database estimates and manual overrides.
6. Create a review screen grouping blocking errors, review warnings and informational notices. Include applicable rule identifiers/effective dates, assumptions and missing inputs. Do not claim regulatory certification; do not invent state-specific requirements. Implement regulatory logic as versioned, testable modules based on verified primary sources; keep current calculation logic intact if already present.
7. Implement export interface with label dimensions, scale, preview and available formats; generate only formats actually implemented. Include separate audit report with recipe inputs, sources, conversions, calculation outputs and rule version. Use print CSS to hide application chrome. Do not place customer formulas or secrets in public/.
8. Reserve adapters for alcohol and cannabis/hemp beverages, but do not enable unverified regulated workflows. Make future category rules and disclosures extensible without redesigning the workspace.
9. Add realistic but explicitly fictional demo project, clearly labeled sample data, and useful empty/loading/error states. Keep demo data isolated from production exports.

## Implementation sequence
- Inspect repository, document framework and existing domain logic, inventory current screens and identify gaps.
- Implement tokens and primitives, then shell/navigation and workspace.
- Connect inputs, persistence and calculation interfaces to the preview. Use deterministic pure functions for calculations and validation; no mock results masquerading as real calculations.
- Add review/export, responsive and print behavior.
- Test and document setup, supported features, known limitations and any unimplemented integration.

## Quality gates
Run type checking, linting, unit tests and production build. Test ingredient import, invalid units, unknown nutrients, zero values, long ingredient names, keyboard navigation, focus restoration, autosave failure, export gating, and 320/768/1024/1440px widths. Verify keyboard-only operation, WCAG AA contrast, no clipping or page overflow, and reduced motion. Test label rendering independently of app theme; rounding must happen at presentation according to verified rules. Do not report tests as passing unless executed. Supply screenshots of desktop workspace, mobile workspace, review and print preview using actual app output if browser tooling is available.

## Scope
This is a UX and implementation brief, not an assertion of legal compliance. Do not change repository visibility, deploy, or introduce paid dependencies without authorization. Keep public design documentation free of private information. Report files changed, commands run, results and blockers.
