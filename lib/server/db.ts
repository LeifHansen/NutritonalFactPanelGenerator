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
  const client = postgres(url, { max: 10 });
  instance = drizzle(client, { schema }) as unknown as Db;
  return instance;
}

/** Tests inject an in-process PGlite database. */
export function setDbForTests(db: Db | null) {
  instance = db;
}
