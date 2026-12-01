import "server-only";
import { drizzle } from "drizzle-orm/postgres-js";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import postgres from "postgres";
import * as schema from "@/database/schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

let instance: Db | null = null;

/** Lazily connects to DATABASE_URL. Throws a clear error when it is not configured. */
export function getDb(): Db {
  if (instance) return instance;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. See docs/DEPLOYMENT.md.");
  // prepare: false keeps queries working through a transaction-mode connection pooler, which is
  // what hosted Postgres providers hand out by default. idle_timeout lets an idle server
  // instance give its connections back instead of holding them open.
  const client = postgres(url, { max: 10, prepare: false, idle_timeout: 20 });
  instance = drizzle(client, { schema }) as unknown as Db;
  return instance;
}
