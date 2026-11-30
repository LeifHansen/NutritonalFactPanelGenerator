import { cookies } from "next/headers";
import { AuthError, createSession, sessionCookie, signUp, signUpSchema } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handle, readJson } from "@/lib/server/http";
import { apiError, clientKey, rateLimit } from "@/lib/server/rateLimit";

export const runtime = "nodejs";

export const POST = handle(async (req: Request) => {
  if (!rateLimit(`signup:${clientKey(req)}`, 10, 60 * 60_000)) return apiError(429, "RATE_LIMITED", "Too many sign-up attempts. Try again later.");
  const input = await readJson(req, signUpSchema);
  const db = getDb();
  try {
    const { userId, organizationId } = await signUp(db, input);
    const { token, expiresAt } = await createSession(db, userId, organizationId);
    (await cookies()).set(sessionCookie(token, expiresAt));
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) {
    if (e instanceof AuthError) return apiError(409, "EMAIL_TAKEN", e.message);
    throw e;
  }
});
