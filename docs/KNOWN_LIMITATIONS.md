# Known limitations (Phase 1, in progress)

Implemented and tested:
- Units and conversions (exact US customary; mass and fluid ounces kept separate; imperial rejected).
- Batch calculation engine (mass contribution, finished-yield concentration, per-portion amounts, nutrient-specific retention with justification). Unknown values are never zero-filled.
- FDA rounding for all mandatory nutrients, %DV rounding, Daily Values (adults and children 4+), RACC-based serving size, servings-per-container rounding, calories via 4/4/9 general factors.

Not yet implemented: UI, USDA integration, imports, label rendering/exports, auth, reports.

Regulatory rules flagged for qualified review are listed in `docs/IMPLEMENTATION_PLAN.md` §5. Generated output is never represented as FDA-approved or guaranteed compliant. All demo/test data in `tests/fixtures` is synthetic.
