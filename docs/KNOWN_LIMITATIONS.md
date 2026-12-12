# Known limitations (Phase 1, in progress)

Implemented and tested:
- Units and conversions (exact US customary; mass and fluid ounces kept separate; imperial rejected).
- Batch calculation engine (mass contribution, finished-yield concentration, per-portion amounts, nutrient-specific retention with justification). Unknown values are never zero-filled.
- FDA rounding for all mandatory nutrients, %DV rounding, Daily Values (adults and children 4+), RACC-based serving size, servings-per-container rounding, calories via 4/4/9 general factors.
- USDA FoodData Central lookup (server-side key, retry/backoff, in-memory cache). USDA results start as *suggested matches* and must be confirmed; density and added-sugar classification are entered by the user because USDA does not supply them for most foods.
- XLSX/CSV/pasted batch sheet import with header detection, column mapping, unit parsing, subtotal checks and percentage formulas.
- PDF batch sheet import for PDFs that contain real text (saved from a spreadsheet, word processor, browser or report tool). The text is read on the server with PDF.js (via `unpdf`); this reader sends nothing to another service. Each page becomes a sheet, a table that continues over several pages is also offered joined, and the result goes through the same column mapping and preview as a spreadsheet. Sideways and rotated pages are turned upright.
- Five-step workflow: Import → Ingredients → Packaging → Review → Export.
- Nutrition Facts artwork (SVG, vector PDF, PNG at 300/600 DPI), ingredient statement, allergen review (FALCPA + FASTER Act), calculation report. Exports are marked DRAFT while blocking issues remain.
- Accounts (email + password, scrypt hashes, server-side sessions stored as SHA-256 hashes) and PostgreSQL persistence. Every customer row carries `organization_id` and every query filters by the caller's organization; cross-organization access is covered by unit tests (PGlite) and an end-to-end test.
- Ingredient versions and formulation revisions are immutable (insert-only). Formulation saves use optimistic concurrency, so a second tab cannot silently overwrite the first.

Current limits:
- **One organization per user.** Sign-up creates a personal workspace with the user as owner. Invitations, switching organizations and role management are not built yet (roles exist in the schema; viewer/reviewer roles are read-only in the API).
- **No password reset or email verification.** There is no email sending in Phase 1. An administrator can reset a password directly in the database.
- **Rate limiting and the USDA cache are per server process (memory).** Use a shared store before running more than one instance.
- **Ingredient deletion has no undo** (the ingredient is soft-deleted and its versions are kept; formulations keep their own snapshot). Formulation deletion is an archive with Undo.
- **USDA integration is fixture-tested only.** The build sandbox cannot reach api.nal.usda.gov; check it once with a real key.
- **The built-in PDF reader reads text, not pictures.** A scanned page or a photo of a sheet has no text, so it is turned away with a message. A scan that carries an OCR text layer is read, with a warning that the scan may have misread characters.
- **AI reading of PDFs is optional and off by default.** When the server has a `GEMINI_API_KEY`, a PDF can be sent to Google Gemini for transcription, one file at a time and only when the user presses "Send to Google and read" after being told where the file goes. On Google's free plan, Google may use what it receives to improve its products (see `docs/DEPLOYMENT.md`). The model only copies the sheet into rows and cells; it is told to write `[unreadable]` instead of guessing, and the result goes through the normal mapping, preview and confirmation. A model can still misread or invent text, so the preview carries a warning. When the PDF has text of its own, each number in the AI reading is looked up in that text and the ones that are missing are pointed out; this cannot show that a number sits on the right row, and for a scan there is nothing to check against. Password-protected files are not sent. **This path has been tested against a stand-in for Google's API only, not against the live service**; check it once with a real key.
- **PDF rows and columns are inferred from where text sits**, because a PDF stores no table. The preview says so and asks the user to compare with the original. Known gaps: a cell whose text wraps onto a second line comes in as a separate, flagged row; ruling lines are not read, so two columns of words printed very close together can come in as one column; only the first 20 pages are read; footers and sign-off lines that sit under the ingredient column come in as flagged rows.
- **Stripe billing is tested against stand-ins only.** The build sandbox has no Stripe keys, so Checkout, the customer portal and webhooks have been exercised with a fake Stripe client (unit tests) and with billing switched on but never reaching Stripe (end-to-end). Check it once in Stripe test mode with the test card before switching to the live key. Billing is per workspace and only the owner can manage it; there are no seats or usage limits.
- **Uploads are limited to 4 MB** (the hosting platform rejects request bodies over 4.5 MB).
- Dual-column labels are not supported.
- **Jurisdiction** is fixed to US FDA conventional beverages. TTB, state hemp/cannabis and non-US rule sets are listed as planned and cannot be selected.
- **Accessibility:** automated axe checks (WCAG 2.2 A/AA rules) pass on the dashboard, every workspace stage and the ingredient library, and keyboard flows are covered by end-to-end tests. A manual screen-reader pass (VoiceOver/NVDA) has not been done yet.
- The ingredient table scrolls sideways inside its card on narrow screens (by design); the page itself does not scroll horizontally at 320, 768, 1024 or 1440 px.

Regulatory rules flagged for qualified review are listed in `docs/IMPLEMENTATION_PLAN.md` §5. Generated output is never represented as FDA-approved or guaranteed compliant. All demo/test data in `tests/fixtures` is synthetic.
