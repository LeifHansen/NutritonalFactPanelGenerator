import { cookies } from "next/headers";
import { AuthError, createSession, logIn, logInSchema, sessionCookie } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handle, HttpError, limitRequests, readJson } from "@/lib/server/http";
import { rateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

const WINDOW_MS = 15 * 60_000;
const TOO_MANY = "Too many login attempts. Wait 15 minutes and try again.";

export const POST = handle(async (req: Request) => {
  const input = await readJson(req, logInSchema);
  limitRequests(req, "login", 20, WINDOW_MS, TOO_MANY);
  if (!rateLimit(`login:${input.email}`, 10, WINDOW_MS)) throw new HttpError(429, "RATE_LIMITED", TOO_MANY);
  const db = getDb();
  try {
    const { userId, organizationId } = await logIn(db, input);
    const { token, expiresAt } = await createSession(db, userId, organizationId);
    (await cookies()).set(sessionCookie(token, expiresAt));
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof AuthError) throw new HttpError(401, "INVALID_CREDENTIALS", e.message);
    throw e;
  }
});
