import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, lt } from "drizzle-orm";
import { z } from "zod";
import { auditEvents, organizationMembers, organizations, sessions, users } from "@/database/schema";
import type { Db } from "./db";
import type { OrgBilling } from "./billing";
import { DUMMY_HASH, hashPassword, verifyPassword } from "./password";
import { SESSION_COOKIE } from "../routes";

export { SESSION_COOKIE };
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

export type Role = "owner" | "editor" | "reviewer" | "viewer";

export interface AuthContext {
  userId: string;
  email: string;
  name: string | null;
  organizationId: string;
  organizationName: string;
  role: Role;
  sessionId: string;
  /** The workspace's copy of its subscription (see lib/server/billing.ts). */
  billing: OrgBilling;
}

export const signUpSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(10, "Use at least 10 characters.").max(200),
  name: z.string().trim().max(120).optional(),
  organizationName: z.string().trim().min(1).max(120).optional(),
});

export const logInSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

export class AuthError extends Error {
  constructor(public code: "email_taken" | "invalid_credentials", message: string) {
    super(message);
  }
}

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function signUp(db: Db, input: z.infer<typeof signUpSchema>) {
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    const existing = await tx.select({ id: users.id }).from(users).where(eq(users.email, input.email)).limit(1);
    if (existing.length) throw new AuthError("email_taken", "An account with that email already exists.");
    const [user] = await tx.insert(users).values({ email: input.email, name: input.name || null, passwordHash }).returning();
    const [org] = await tx.insert(organizations).values({ name: input.organizationName || `${input.name || input.email}'s workspace` }).returning();
    await tx.insert(organizationMembers).values({ organizationId: org.id, userId: user.id, role: "owner" });
    await tx.insert(auditEvents).values({ organizationId: org.id, userId: user.id, action: "account.created", entityType: "user", entityId: user.id });
    return { userId: user.id, organizationId: org.id };
  });
}

/** Returns the user and their first organization, or throws invalid_credentials. */
export async function logIn(db: Db, input: z.infer<typeof logInSchema>) {
  const [user] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
  const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new AuthError("invalid_credentials", "Email or password is incorrect.");
  const [membership] = await db.select().from(organizationMembers).where(eq(organizationMembers.userId, user.id)).orderBy(organizationMembers.createdAt).limit(1);
  if (!membership) throw new AuthError("invalid_credentials", "Email or password is incorrect.");
  return { userId: user.id, organizationId: membership.organizationId };
}

/** Starts a session and clears this user's expired ones, so the sessions table does not grow forever. */
export async function createSession(db: Db, userId: string, organizationId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.delete(sessions).where(and(eq(sessions.userId, userId), lt(sessions.expiresAt, new Date())));
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, organizationId, expiresAt });
  return { token, expiresAt };
}

export async function destroySession(db: Db, token: string) {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}

export async function contextFromToken(db: Db, token: string | undefined | null): Promise<AuthContext | null> {
  if (!token || token.length > 200) return null;
  const rows = await db
    .select({
      sessionId: sessions.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      organizationId: organizations.id,
      organizationName: organizations.name,
      role: organizationMembers.role,
      billing: {
        trialEndsAt: organizations.trialEndsAt,
        subscriptionStatus: organizations.subscriptionStatus,
        currentPeriodEnd: organizations.currentPeriodEnd,
        cancelAtPeriodEnd: organizations.cancelAtPeriodEnd,
        stripeCustomerId: organizations.stripeCustomerId,
        billingSyncedAt: organizations.billingSyncedAt,
      },
    })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(organizations, eq(organizations.id, sessions.organizationId))
    .innerJoin(organizationMembers, and(eq(organizationMembers.organizationId, sessions.organizationId), eq(organizationMembers.userId, sessions.userId)))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

export function sessionCookie(token: string, expiresAt: Date) {
  return {
    name: SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  };
}
