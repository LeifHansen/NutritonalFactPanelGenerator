# Nutritional Fact Panel Generator

Web app that turns ready-to-drink beverage batch sheets into FDA Nutrition Facts panels, ingredient statements and calculation reports.

> Generated labels are not FDA-approved or guaranteed compliant. Rules marked for review in `docs/IMPLEMENTATION_PLAN.md` §5 need sign-off from a qualified regulatory professional.

## Status

Phase 1 (conventional beverages) is in progress. See `docs/IMPLEMENTATION_PLAN.md` and `docs/KNOWN_LIMITATIONS.md`.

- Done: units, deterministic calculation engine, FDA rounding / Daily Values / serving size / calories with 21 CFR citations, USDA lookup, XLSX/CSV/PDF import (with optional AI reading of scanned PDFs, off unless a key is set), five-step workflow UI, label artwork (SVG/PDF/PNG), ingredient statement, allergens, calculation report, accounts and PostgreSQL persistence with organization isolation, tests.
- Fruit Stand Modern visual design and the approved brand sheet (see `docs/DESIGN_SYSTEM.md`): clipboard logo and app icons, dashboard hero and workflow tiles, collapsible navigation, 60/40 workspace with live label preview, mobile Editor/Preview toggle, fictional sample project.

## Development

Needs PostgreSQL; see `docs/DEPLOYMENT.md`.

```bash
npm install
npm run db:migrate
npm test          # Vitest
npm run typecheck
npm run dev       # Next.js dev server
npm run build && npm run e2e   # Playwright end-to-end tests
```

Copy `.env.example` to `.env.local` and fill in values. The USDA FoodData Central key is free and server-only.

## Layout

- `lib/units`, `lib/decimal.ts`: exact unit conversions (Decimal.js)
- `lib/calculations`: batch nutrient calculation engine
- `lib/regulatory/fda`: FDA conventional-food rules module
- `database/schema`, `database/migrations`: Drizzle ORM schema and SQL migrations
- `lib/server`: sessions and auth, organization-scoped repository, API helpers
- `app/api`: route handlers (all data routes require a session)
- `tests/`: unit and regulatory tests; `tests/fixtures` holds synthetic data only
