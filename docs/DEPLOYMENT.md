# Running and deploying

## Requirements

- Node.js 22 (pinned in `package.json`; this is the version the test suite runs on)
- PostgreSQL 14 or later (any managed Postgres works)

## Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | `postgres://user:password@host:5432/dbname` |
| `USDA_FDC_API_KEY` | for USDA lookup | Free key from https://fdc.nal.usda.gov/api-key-signup. Server-only. The name `USDA_API_KEY` works too. |
| `GEMINI_API_KEY` | for AI reading of PDFs | Free key from https://aistudio.google.com/apikey. Server-only. The names `GOOGLE_API_KEY` and `GOOGLE_GENERATIVE_AI_API_KEY` work too. Without it the option is not shown. See "AI reading of PDFs" below. |
| `GEMINI_MODEL` | no | Use one named Gemini model instead of the built-in list (`gemini-3.8-flash`, then `gemini-3.6-flash`). |

Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`, so serve production over HTTPS.

## AI reading of PDFs

The import reads PDFs with its own reader, on the server, and sends them nowhere. With `GEMINI_API_KEY` set, the Import stage also offers "Send to Google and read" for a PDF, for scans and for tables the built-in reader gets wrong. What to know before switching it on:

- It only runs when a signed-in user presses that button for one file. The screen says first that the whole file goes to Google.
- The server sends the PDF and a fixed set of transcription rules to Google's Gemini API and asks Google not to store the exchange (`store: false`). Google's pricing page (read on 2026-12-07) says content sent with a free-plan key is used to improve its products, and content sent with a paid-plan key is not. Decide which you need before staff upload confidential formulas.
- The model only copies the sheet into rows and cells. Quantities, units and every calculation go through the same deterministic code as any other import, and nothing is saved until the user confirms the preview.
- The free plan has usage limits. When they are used up the user is told to try again later. A key on a paid plan is billed by Google for each reading.
- Only owners and editors can use it, and each address is limited to 6 AI readings a minute.
- A changed variable needs a redeploy to take effect.

## Local development

```bash
docker compose up -d          # local Postgres on :5432 (or use your own)
cp .env.example .env.local
npm install
npm run db:migrate            # applies database/migrations
npm run dev
```

Open http://localhost:3000, create an account, and you are taken to your workspace.

## Schema changes

Edit `database/schema/index.ts`, then `npm run db:generate` to write a new SQL migration into `database/migrations`, review it, and commit it. Apply with `npm run db:migrate` before starting the new build.

## Tests

- `npm test` runs unit tests. Database tests use PGlite (in-process Postgres), so no server is needed.
- `npm run build && npm run e2e` runs Playwright against a real Postgres at `E2E_DATABASE_URL` (default `postgres://postgres:postgres@localhost:5432/bls_e2e`). Migrations are applied automatically; each test signs up a fresh account.

## Deploying to Vercel

The repository is set up so that importing it into Vercel is enough. `vercel.json` points the build at `scripts/vercel-build.sh`, which applies pending database migrations on production builds and then runs the normal build.

1. In Vercel, choose **Add New → Project** and import this repository. The first build fails with "DATABASE_URL is not set" because there is no database yet. That is expected.
2. Open the project's **Storage** tab and create a Postgres database from the Marketplace. Connect it to the project so that it sets `DATABASE_URL` for the Production environment. Pick the region closest to the project's function region.
3. Optional: under **Settings → Environment Variables**, add `USDA_FDC_API_KEY` to enable USDA lookup, and `GEMINI_API_KEY` to enable AI reading of scanned PDFs.
4. Redeploy from the **Deployments** tab. The build applies the migrations, and the site is live at the project's `.vercel.app` address. Create your account at `/signup`.

After that, every merge to `main` deploys on its own, and migrations committed to `database/migrations` are applied before the new build goes live.

Things to know:

- **Preview deployments never run migrations.** A pull request cannot change the production database before it is merged. If previews share the production database, a preview of a branch that adds a migration will not work until the migration is merged. Give previews their own database if you need that.
- **Rate limiting is per server instance.** Vercel can run several instances at once, so the login and sign-up limits are looser there than on a single server. Move the limiter to a shared store before opening sign-up to the public (see `docs/KNOWN_LIMITATIONS.md`).
- **The database connection** goes through the provider's connection pooler. Migrations use `DATABASE_URL_UNPOOLED` when the provider sets it and `DATABASE_URL` otherwise.
- There is no email sending, so there is no password reset. Keep that in mind before inviting other people.

## Other hosts

Any host that runs Node.js 22 and can reach a PostgreSQL database works: set the environment variables above, run `npm run db:migrate`, then `npm run build` and `npm start`.

## Before going public

- Put the app behind HTTPS.
- Replace the in-memory rate limiter with a shared store if you run more than one instance.
- Back up the database. Ingredient versions and formulation revisions are the audit trail for every label.
