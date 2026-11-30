import { cookies } from "next/headers";
import { AuthError, createSession, logIn, logInSchema, sessionCookie } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handle, readJson } from "@/lib/server/http";
import { apiError, clientKey, rateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

export const POST = handle(async (req: Request) => {
  const input = await readJson(req, logInSchema);
  if (!rateLimit(`login:${clientKey(req)}`, 20, 15 * 60_000) || !rateLimit(`login:${input.email}`, 10, 15 * 60_000))
    return apiError(429, "RATE_LIMITED", "Too many login attempts. Wait 15 minutes and try again.");
  const db = getDb();
  try {
    const { userId, organizationId } = await logIn(db, input);
    const { token, expiresAt } = await createSession(db, userId, organizationId);
    (await cookies()).set(sessionCookie(token, expiresAt));
    return Response.json({ ok: true });
  } catch (e) {
    if (e instanceof AuthError) return apiError(401, "INVALID_CREDENTIALS", e.message);
    throw e;
  }
});
