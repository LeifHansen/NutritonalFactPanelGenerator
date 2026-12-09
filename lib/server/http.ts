import "server-only";
import { cookies } from "next/headers";
import type { z } from "zod";
import { contextFromToken, SESSION_COOKIE, type AuthContext } from "./auth";
import { currentAccess } from "./billing";
import { getDb, type Db } from "./db";
import { clientKey, rateLimit } from "./rateLimit";
import { canEdit } from "./repo";
import { CATEGORY_OPTIONS } from "@/lib/formulation/draft";

export const MAX_JSON_BYTES = 1_000_000;

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

const apiError = (status: number, code: string, message: string) => Response.json({ ok: false, error: { code, message } }, { status });

/**
 * Mutating requests must come from this site (defense in depth on top of SameSite=Lax cookies).
 * `handle` runs this once for every route, so individual routes and helpers never repeat it.
 */
function checkOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (!origin) return; // same-origin fetches from older browsers and server-side tests
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    if (new URL(origin).host !== host) throw new HttpError(403, "BAD_ORIGIN", "Request blocked: it did not come from this site.");
  } catch (e) {
    if (e instanceof HttpError) throw e;
    throw new HttpError(403, "BAD_ORIGIN", "Request blocked: it did not come from this site.");
  }
}

/**
 * The signed-in user, or 401. Unless `subscription: false` (the account and billing routes), the
 * workspace must also be in its free trial or subscribed, or the request gets 402 and the browser
 * client sends the user to the billing page.
 */
export async function requireAuth(opts: { write?: boolean; subscription?: boolean } = {}): Promise<{ db: Db; ctx: AuthContext }> {
  const db = getDb();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const ctx = await contextFromToken(db, token);
  if (!ctx) throw new HttpError(401, "UNAUTHENTICATED", "Please log in.");
  if (opts.subscription !== false && !(await currentAccess(db, ctx)).allowed) {
    throw new HttpError(402, "SUBSCRIPTION_REQUIRED", "Your free trial has ended. Subscribe to keep using the app.");
  }
  if (opts.write && !canEdit(ctx.role)) throw new HttpError(403, "FORBIDDEN", "Your role can view but not change this workspace.");
  return { db, ctx };
}

export async function readJson<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_JSON_BYTES) throw new HttpError(413, "TOO_LARGE", "Request is too large.");
  const text = await req.text();
  if (text.length > MAX_JSON_BYTES) throw new HttpError(413, "TOO_LARGE", "Request is too large.");
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HttpError(400, "BAD_JSON", "Request body is not valid JSON.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, "INVALID", parsed.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).slice(0, 5).join("; "));
  return parsed.data;
}

/** Throws 429 once a client (by forwarded address) exceeds `limit` requests per window for this scope. */
export function limitRequests(req: Request, scope: string, limit: number, windowMs: number, message: string) {
  if (!rateLimit(`${scope}:${clientKey(req)}`, limit, windowMs)) throw new HttpError(429, "RATE_LIMITED", message);
}

/**
 * Wraps every route handler: checks the request origin, turns HttpErrors into JSON errors and
 * makes sure nothing else leaks details.
 */
export function handle<A extends [Request, ...unknown[]]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      checkOrigin(args[0]);
      return await fn(...args);
    } catch (e) {
      if (e instanceof HttpError) return apiError(e.status, e.code, e.message);
      if (e instanceof Error && e.message.startsWith("DATABASE_URL")) return apiError(503, "DB_NOT_CONFIGURED", "The database is not configured on this server.");
      console.error(e);
      return apiError(500, "SERVER_ERROR", "Something went wrong on the server.");
    }
  };
}

/** Regulated categories are shown as "in development" and cannot be saved. */
export function assertSelectableCategory(category: string) {
  const opt = CATEGORY_OPTIONS.find((o) => o.value === category);
  if (!opt || opt.disabled) throw new HttpError(400, "CATEGORY_UNAVAILABLE", "That product category is not available yet.");
}
