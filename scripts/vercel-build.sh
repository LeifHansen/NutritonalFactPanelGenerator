#!/bin/sh
# Build step for Vercel (see vercel.json and docs/DEPLOYMENT.md).
#
# Production builds apply pending database migrations before building, so the schema is in place
# before the new code serves traffic. Preview builds never migrate: a pull request must not be
# able to change the production database before it is merged.
set -e

if [ "$VERCEL_ENV" = "production" ]; then
  if [ -z "$DATABASE_URL" ]; then
    echo "DATABASE_URL is not set. Add a Postgres database to this project, then redeploy. See docs/DEPLOYMENT.md." >&2
    exit 1
  fi
  # Migrations prefer a direct connection when the database provider supplies one.
  DATABASE_URL="${DATABASE_URL_UNPOOLED:-$DATABASE_URL}" npm run db:migrate
fi

npm run build
