# Known limitations (Phase 1, in progress)

Implemented and tested:
- Units and conversions (exact US customary; mass and fluid ounces kept separate; imperial rejected).
- Batch calculation engine (mass contribution, finished-yield concentration, per-portion amounts, nutrient-specific retention with justification). Unknown values are never zero-filled.
- FDA rounding for all mandatory nutrients, %DV rounding, Daily Values (adults and children 4+), RACC-based serving size, servings-per-container rounding, calories via 4/4/9 general factors.
- USDA FoodData Central lookup (server-side key, retry/backoff, in-memory cache). USDA results start as *suggested matches* and must be confirmed; density and added-sugar classification are entered by the user because USDA does not supply them for most foods.
- XLSX/CSV/pasted batch sheet import with header detection, column mapping, unit parsing, subtotal checks and percentage formulas.
- Five-step workflow: Import → Ingredients → Packaging → Review → Export (JSON calculation and CSV nutrition summary, marked DRAFT while blocking issues remain).

Interim behaviour (replaced in later PRs):
- **Storage:** formulations, revisions and the ingredient library are saved in the browser's localStorage. They do not sync between devices and are lost if browser data is cleared. Postgres persistence arrives with accounts.
- **No accounts yet:** the API routes are not authenticated; they are rate-limited per IP. Do not deploy publicly until auth lands.
- **USDA cache** is per server process (memory). A Postgres-backed cache is planned.

Not yet implemented: Nutrition Facts artwork (SVG/PDF/PNG), ingredient statement, allergen review, calculation report, accounts and organization isolation, PDF batch sheets, dual-column labels.

Regulatory rules flagged for qualified review are listed in `docs/IMPLEMENTATION_PLAN.md` §5. Generated output is never represented as FDA-approved or guaranteed compliant. All demo/test data in `tests/fixtures` is synthetic.
