import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../helpers/testDb";
import type { Db } from "@/lib/server/db";
import { AuthError, contextFromToken, createSession, destroySession, logIn, signUp, type AuthContext } from "@/lib/server/auth";
import * as repo from "@/lib/server/repo";
import { blankProfile, emptyDraft } from "@/lib/formulation/draft";
import { auditEvents, formulations, sessions } from "@/database/schema";
import { eq } from "drizzle-orm";

let db: Db;
let close: () => Promise<void>;
let alice: AuthContext;
let bob: AuthContext;

async function account(email: string): Promise<AuthContext> {
  const { userId, organizationId } = await signUp(db, { email, password: "correct horse battery", name: email.split("@")[0] });
  const { token } = await createSession(db, userId, organizationId);
  const ctx = await contextFromToken(db, token);
  if (!ctx) throw new Error("no context");
  return ctx;
}

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  alice = await account("alice@example.test");
  bob = await account("bob@example.test");
}, 60_000);
afterAll(async () => close());

describe("accounts and sessions", () => {
  it("creates a personal organization with the user as owner", () => {
    expect(alice.role).toBe("owner");
    expect(alice.organizationId).not.toBe(bob.organizationId);
  });

  it("rejects a duplicate email", async () => {
    await expect(signUp(db, { email: "alice@example.test", password: "another long password" })).rejects.toBeInstanceOf(AuthError);
  });

  it("logs in with the right password only", async () => {
    await expect(logIn(db, { email: "alice@example.test", password: "correct horse battery" })).resolves.toMatchObject({ userId: alice.userId });
    await expect(logIn(db, { email: "alice@example.test", password: "wrong password!!" })).rejects.toMatchObject({ code: "invalid_credentials" });
    await expect(logIn(db, { email: "nobody@example.test", password: "whatever12345" })).rejects.toMatchObject({ code: "invalid_credentials" });
  });

  it("ignores unknown or destroyed session tokens", async () => {
    expect(await contextFromToken(db, "not-a-real-token")).toBeNull();
    const { token } = await createSession(db, alice.userId, alice.organizationId);
    expect(await contextFromToken(db, token)).not.toBeNull();
    await destroySession(db, token);
    expect(await contextFromToken(db, token)).toBeNull();
  });

  it("clears a user's expired sessions when a new one starts, and nobody else's", async () => {
    const past = new Date(Date.now() - 60_000);
    await db.insert(sessions).values([
      { tokenHash: "expired-alice", userId: alice.userId, organizationId: alice.organizationId, expiresAt: past },
      { tokenHash: "expired-bob", userId: bob.userId, organizationId: bob.organizationId, expiresAt: past },
    ]);
    await createSession(db, alice.userId, alice.organizationId);
    const left = (await db.select({ tokenHash: sessions.tokenHash }).from(sessions)).map((s) => s.tokenHash);
    expect(left).not.toContain("expired-alice");
    expect(left).toContain("expired-bob");
    // The session Alice signed up with is still valid and untouched.
    expect((await db.select().from(sessions).where(eq(sessions.id, alice.sessionId)))).toHaveLength(1);
  });
});

describe("ingredient library", () => {
  it("keeps every saved version immutable and bumps the revision", async () => {
    const first = await repo.saveIngredient(db, alice, { ...blankProfile("Citric acid"), nutrients: { sodium: { amount: "0", per: { value: "100", unit: "g" }, status: "explicit_zero" } } });
    expect(first.revision).toBe(1);
    const second = await repo.saveIngredient(db, alice, { ...first, sourceNote: "Spec rev B" });
    expect(second.id).toBe(first.id);
    expect(second.revision).toBe(2);
    const history = await repo.getIngredientRevisions(db, alice, first.id);
    expect(history?.map((h) => h.revision)).toEqual([2, 1]);
    expect(history?.[1].sourceNote).toBeUndefined();
  });

  it("assigns a new id when a client sends an id it does not own", async () => {
    const [aliceIngredient] = await repo.listIngredients(db, alice);
    const saved = await repo.saveIngredient(db, bob, { ...aliceIngredient, name: "Hijack attempt" });
    expect(saved.id).not.toBe(aliceIngredient.id);
    const after = await repo.getIngredientRevisions(db, alice, aliceIngredient.id);
    expect(after?.[0].name).toBe("Citric acid");
  });

  it("never lists, reads or deletes another organization's ingredients", async () => {
    const [aliceIngredient] = await repo.listIngredients(db, alice);
    expect((await repo.listIngredients(db, bob)).map((p) => p.id)).not.toContain(aliceIngredient.id);
    expect(await repo.getIngredientRevisions(db, bob, aliceIngredient.id)).toBeNull();
    expect(await repo.deleteIngredient(db, bob, aliceIngredient.id)).toBe(false);
    expect(await repo.listIngredients(db, alice)).toHaveLength(1);
  });

  it("soft-deletes but keeps versions", async () => {
    const p = await repo.saveIngredient(db, alice, blankProfile("Temporary"));
    expect(await repo.deleteIngredient(db, alice, p.id)).toBe(true);
    expect((await repo.listIngredients(db, alice)).map((x) => x.id)).not.toContain(p.id);
    expect(await repo.getIngredientRevisions(db, alice, p.id)).toHaveLength(1);
  });
});

describe("formulations", () => {
  it("creates, reads and saves with optimistic concurrency", async () => {
    const { draft, version } = await repo.createFormulation(db, alice, { ...emptyDraft(), productName: "Lemon Lime" });
    expect(version).toBe(1);
    const saved = await repo.updateFormulation(db, alice, draft.id, { ...draft, brand: "Example" }, 1);
    expect(saved).toMatchObject({ ok: true, version: 2 });
    const stale = await repo.updateFormulation(db, alice, draft.id, { ...draft, brand: "Stale" }, 1);
    expect(stale).toMatchObject({ ok: false, reason: "conflict", currentVersion: 2 });
    const loaded = await repo.getFormulation(db, alice, draft.id);
    expect(loaded?.draft.brand).toBe("Example");
  });

  it("stores the server-assigned id and timestamps in the working copy with a single write", async () => {
    const client = { ...emptyDraft(), id: "client-made-id", productName: "Single write" };
    const { draft } = await repo.createFormulation(db, alice, client);
    expect(draft.id).not.toBe("client-made-id");
    const [row] = await db.select().from(formulations).where(eq(formulations.id, draft.id));
    expect(row.version).toBe(1);
    expect(row.workingCopy).toMatchObject({ id: draft.id, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() });
    expect(await repo.archiveFormulation(db, alice, draft.id)).toBe(true);
  });

  it("snapshots revisions from the stored working copy", async () => {
    const [summary] = await repo.listFormulations(db, alice);
    const rev1 = await repo.createRevision(db, alice, summary.id, "First");
    const current = await repo.getFormulation(db, alice, summary.id);
    await repo.updateFormulation(db, alice, summary.id, { ...current!.draft, brand: "Changed" }, current!.version);
    const rev2 = await repo.createRevision(db, alice, summary.id, "Second");
    expect([rev1?.revision, rev2?.revision]).toEqual([1, 2]);
    // The history lists revisions without their snapshots; each snapshot is read on demand.
    const loaded = await repo.getFormulation(db, alice, summary.id);
    expect(loaded?.draft.history).toEqual([
      { revision: 1, savedAt: expect.any(String), note: "First" },
      { revision: 2, savedAt: expect.any(String), note: "Second" },
    ]);
    expect((await repo.getRevisionSnapshot(db, alice, summary.id, 1))?.brand).toBe("Example");
    expect((await repo.getRevisionSnapshot(db, alice, summary.id, 2))?.brand).toBe("Changed");
    expect(await repo.getRevisionSnapshot(db, alice, summary.id, 3)).toBeNull();
    expect(await repo.getRevisionSnapshot(db, alice, summary.id, 1.5)).toBeNull();
  });

  it("isolates formulations between organizations", async () => {
    const [summary] = await repo.listFormulations(db, alice);
    expect(await repo.listFormulations(db, bob)).toHaveLength(0);
    expect(await repo.getFormulation(db, bob, summary.id)).toBeNull();
    expect(await repo.updateFormulation(db, bob, summary.id, emptyDraft(), 1)).toMatchObject({ ok: false, reason: "not_found" });
    expect(await repo.createRevision(db, bob, summary.id, "x")).toBeNull();
    expect(await repo.getRevisionSnapshot(db, bob, summary.id, 1)).toBeNull();
    expect(await repo.duplicateFormulation(db, bob, summary.id)).toBeNull();
    expect(await repo.archiveFormulation(db, bob, summary.id)).toBe(false);
    expect(await repo.restoreFormulation(db, bob, summary.id)).toBe(false);
  });

  it("treats malformed ids as missing", async () => {
    expect(await repo.getFormulation(db, alice, "../../etc")).toBeNull();
  });

  it("duplicates without history and archives with undo", async () => {
    const [summary] = await repo.listFormulations(db, alice);
    const copy = await repo.duplicateFormulation(db, alice, summary.id);
    expect(copy?.draft.productName).toBe("Lemon Lime (copy)");
    expect(copy?.draft.history).toEqual([]);
    expect(await repo.archiveFormulation(db, alice, copy!.draft.id)).toBe(true);
    expect((await repo.listFormulations(db, alice)).map((s) => s.id)).not.toContain(copy!.draft.id);
    expect(await repo.restoreFormulation(db, alice, copy!.draft.id)).toBe(true);
    expect((await repo.listFormulations(db, alice)).map((s) => s.id)).toContain(copy!.draft.id);
  });

  it("hides revision snapshots while the formulation is archived", async () => {
    const [summary] = (await repo.listFormulations(db, alice)).filter((s) => s.productName === "Lemon Lime");
    expect(await repo.archiveFormulation(db, alice, summary.id)).toBe(true);
    expect(await repo.getRevisionSnapshot(db, alice, summary.id, 1)).toBeNull();
    expect(await repo.restoreFormulation(db, alice, summary.id)).toBe(true);
    expect(await repo.getRevisionSnapshot(db, alice, summary.id, 1)).not.toBeNull();
  });

  it("limits the list to the most recently updated formulations", async () => {
    const all = await repo.listFormulations(db, alice);
    expect(all.length).toBeGreaterThan(1);
    const [newest] = await repo.listFormulations(db, alice, 1);
    expect(newest.id).toBe(all[0].id);
    expect(await repo.listFormulations(db, alice, 1)).toHaveLength(1);
  });

  it("writes audit events scoped to the organization", async () => {
    const events = await db.select().from(auditEvents).where(eq(auditEvents.organizationId, alice.organizationId));
    expect(events.map((e) => e.action)).toEqual(expect.arrayContaining(["account.created", "formulation.created", "formulation.revision_saved", "ingredient.revised"]));
  });
});
