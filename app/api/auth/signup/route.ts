import { cookies } from "next/headers";
import { AuthError, createSession, sessionCookie, signUp, signUpSchema } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handle, HttpError, limitRequests, readJson } from "@/lib/server/http";

export const runtime = "nodejs";

export const POST = handle(async (req: Request) => {
  limitRequests(req, "signup", 10, 60 * 60_000, "Too many sign-up attempts. Try again later.");
  const input = await readJson(req, signUpSchema);
  const db = getDb();
  try {
    const { userId, organizationId } = await signUp(db, input);
    const { token, expiresAt } = await createSession(db, userId, organizationId);
    (await cookies()).set(sessionCookie(token, expiresAt));
    return Response.json({ ok: true }, { status: 201 });
  } catch (e) {
    if (e instanceof AuthError) throw new HttpError(409, "EMAIL_TAKEN", e.message);
    throw e;
  }
});
