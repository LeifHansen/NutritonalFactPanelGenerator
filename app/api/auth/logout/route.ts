import { cookies } from "next/headers";
import { destroySession, SESSION_COOKIE } from "@/lib/server/auth";
import { getDb } from "@/lib/server/db";
import { handle } from "@/lib/server/http";

export const runtime = "nodejs";

export const POST = handle(async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await destroySession(getDb(), token);
  jar.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
});
