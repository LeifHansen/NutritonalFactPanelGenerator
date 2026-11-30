# Running and deploying

## Requirements

- Node.js 20 or later
- PostgreSQL 14 or later (any managed Postgres works)

## Environment

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | `postgres://user:password@host:5432/dbname` |
| `USDA_FDC_API_KEY` | for USDA lookup | Free key from https://fdc.nal.usda.gov/api-key-signup. Server-only. |

Session cookies are `HttpOnly`, `SameSite=Lax`, and `Secure` when `NODE_ENV=production`, so serve production over HTTPS.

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

## Before going public

- Put the app behind HTTPS.
- Replace the in-memory rate limiter with a shared store if you run more than one instance.
- Back up the database. Ingredient versions and formulation revisions are the audit trail for every label.
