import "server-only";
import { randomUUID } from "node:crypto";
import { and, desc, eq, isNull, max, sql } from "drizzle-orm";
import { auditEvents, formulationRevisions, formulations, ingredients, ingredientVersions } from "@/database/schema";
import type { FormulationDraft, DraftRevision, IngredientProfile, WorkingCopy } from "@/lib/formulation/draft";
import { CALCULATION_ENGINE_VERSION } from "@/lib/calculations/engine";
import { FDA_RULESET_VERSION } from "@/lib/regulatory/fda/sources";
import type { Db } from "./db";
import type { AuthContext, Role } from "./auth";

/**
 * Repository layer. Every function takes the caller's organization from the session context and
 * filters on it, so a row id from another organization behaves exactly like a missing row.
 */
export type Ctx = Pick<AuthContext, "organizationId" | "userId" | "role">;

export const canEdit = (role: Role) => role === "owner" || role === "editor";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

async function audit(db: Db | Tx, ctx: Ctx, action: string, entityType: string, entityId: string | null, detail?: unknown) {
  await db.insert(auditEvents).values({ organizationId: ctx.organizationId, userId: ctx.userId, action, entityType, entityId, detail: detail ?? null });
}

// ---------------------------------------------------------------- ingredients

function toProfile(row: { id: string; revision: number; profile: unknown; createdAt: Date }): IngredientProfile {
  return { ...(row.profile as IngredientProfile), id: row.id, revision: row.revision, updatedAt: row.createdAt.toISOString() };
}

export async function listIngredients(db: Db, ctx: Ctx): Promise<IngredientProfile[]> {
  const rows = await db
    .select({ id: ingredients.id, revision: ingredientVersions.revision, profile: ingredientVersions.profile, createdAt: ingredientVersions.createdAt })
    .from(ingredients)
    .innerJoin(ingredientVersions, and(eq(ingredientVersions.ingredientId, ingredients.id), eq(ingredientVersions.revision, ingredients.currentRevision)))
    .where(and(eq(ingredients.organizationId, ctx.organizationId), isNull(ingredients.deletedAt)))
    .orderBy(ingredients.name);
  return rows.map(toProfile);
}

/**
 * Saving never edits a stored version: an existing ingredient gets a new revision, anything else
 * becomes a new ingredient with a server-assigned id. Drafts keep the snapshot they were built with.
 */
export async function saveIngredient(db: Db, ctx: Ctx, profile: IngredientProfile): Promise<IngredientProfile> {
  return db.transaction(async (tx) => {
    const { id: clientId, revision: _r, updatedAt: _u, ...body } = profile; // eslint-disable-line @typescript-eslint/no-unused-vars
    let ingredientId: string | null = null;
    let revision = 1;
    if (isUuid(clientId)) {
      const [bumped] = await tx
        .update(ingredients)
        .set({ currentRevision: sql`${ingredients.currentRevision} + 1`, name: body.name, source: body.source, usdaFdcId: body.fdcId ?? null, updatedAt: new Date() })
        .where(and(eq(ingredients.id, clientId), eq(ingredients.organizationId, ctx.organizationId), isNull(ingredients.deletedAt)))
        .returning({ id: ingredients.id, currentRevision: ingredients.currentRevision });
      if (bumped) {
        ingredientId = bumped.id;
        revision = bumped.currentRevision;
      }
    }
    if (!ingredientId) {
      const [created] = await tx
        .insert(ingredients)
        .values({ organizationId: ctx.organizationId, name: body.name, source: body.source, usdaFdcId: body.fdcId ?? null, currentRevision: 1 })
        .returning({ id: ingredients.id });
      ingredientId = created.id;
    }
    const [version] = await tx
      .insert(ingredientVersions)
      .values({ ingredientId, organizationId: ctx.organizationId, revision, profile: body, createdBy: ctx.userId })
      .returning();
    await audit(tx, ctx, revision === 1 ? "ingredient.created" : "ingredient.revised", "ingredient", ingredientId, { revision });
    return toProfile({ id: ingredientId, revision, profile: version.profile, createdAt: version.createdAt });
  });
}

export async function getIngredientRevisions(db: Db, ctx: Ctx, id: string): Promise<IngredientProfile[] | null> {
  if (!isUuid(id)) return null;
  const rows = await db
    .select({ id: ingredientVersions.ingredientId, revision: ingredientVersions.revision, profile: ingredientVersions.profile, createdAt: ingredientVersions.createdAt })
    .from(ingredientVersions)
    .where(and(eq(ingredientVersions.ingredientId, id), eq(ingredientVersions.organizationId, ctx.organizationId)))
    .orderBy(desc(ingredientVersions.revision));
  return rows.length ? rows.map(toProfile) : null;
}

/** Soft delete: versions stay so formulation snapshots and revisions remain traceable. */
export async function deleteIngredient(db: Db, ctx: Ctx, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .update(ingredients)
    .set({ deletedAt: new Date() })
    .where(and(eq(ingredients.id, id), eq(ingredients.organizationId, ctx.organizationId), isNull(ingredients.deletedAt)))
    .returning({ id: ingredients.id });
  if (rows.length) await audit(db, ctx, "ingredient.deleted", "ingredient", id);
  return rows.length > 0;
}

// ---------------------------------------------------------------- formulations

const stripHistory = (d: FormulationDraft | WorkingCopy): WorkingCopy => {
  const { history: _h, ...rest } = d as FormulationDraft; // eslint-disable-line @typescript-eslint/no-unused-vars
  return rest;
};

const columnsFrom = (d: WorkingCopy) => ({
  productName: d.productName ?? "",
  brand: d.brand ?? "",
  sku: d.sku ?? "",
  category: d.category,
});

/** A formulation the caller may see: same organization and not archived. */
const visible = (ctx: Ctx, id: string) => and(eq(formulations.id, id), eq(formulations.organizationId, ctx.organizationId), isNull(formulations.archivedAt));

/**
 * Current working copies (without revision history), most recently updated first. Pass a limit
 * when only the first few are shown, so the rest are never read or sent.
 */
export async function listFormulations(db: Db, ctx: Ctx, limit?: number): Promise<FormulationDraft[]> {
  const query = db
    .select()
    .from(formulations)
    .where(and(eq(formulations.organizationId, ctx.organizationId), isNull(formulations.archivedAt)))
    .orderBy(desc(formulations.updatedAt));
  const rows = await (limit ? query.limit(limit) : query);
  return rows.map((r) => ({ ...(r.workingCopy as WorkingCopy), id: r.id, updatedAt: r.updatedAt.toISOString(), history: [] }));
}

/** One insert: the id and timestamps are chosen here so the stored working copy carries them from the start. */
export async function createFormulation(db: Db, ctx: Ctx, draft: FormulationDraft | WorkingCopy): Promise<{ draft: FormulationDraft; version: number }> {
  const id = randomUUID();
  const now = new Date();
  const stored: WorkingCopy = { ...stripHistory(draft), id, createdAt: now.toISOString(), updatedAt: now.toISOString() };
  const [row] = await db
    .insert(formulations)
    .values({ id, organizationId: ctx.organizationId, ...columnsFrom(stored), workingCopy: stored, createdBy: ctx.userId, createdAt: now, updatedAt: now })
    .returning({ version: formulations.version });
  await audit(db, ctx, "formulation.created", "formulation", id);
  return { draft: { ...stored, history: [] }, version: row.version };
}

/** Revision list without the snapshots, which can be large and are only needed on restore. */
async function loadHistory(db: Db, ctx: Ctx, id: string): Promise<DraftRevision[]> {
  const revs = await db
    .select({ revision: formulationRevisions.revision, createdAt: formulationRevisions.createdAt, note: formulationRevisions.note })
    .from(formulationRevisions)
    .where(and(eq(formulationRevisions.formulationId, id), eq(formulationRevisions.organizationId, ctx.organizationId)))
    .orderBy(formulationRevisions.revision);
  return revs.map((r) => ({ revision: r.revision, savedAt: r.createdAt.toISOString(), note: r.note }));
}

async function loadWorkingCopy(db: Db, ctx: Ctx, id: string): Promise<{ workingCopy: WorkingCopy; version: number } | null> {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(formulations).where(visible(ctx, id)).limit(1);
  if (!row) return null;
  return { workingCopy: { ...(row.workingCopy as WorkingCopy), id: row.id, updatedAt: row.updatedAt.toISOString() }, version: row.version };
}

export async function getFormulation(db: Db, ctx: Ctx, id: string): Promise<{ draft: FormulationDraft; version: number } | null> {
  const found = await loadWorkingCopy(db, ctx, id);
  if (!found) return null;
  return { draft: { ...found.workingCopy, history: await loadHistory(db, ctx, id) }, version: found.version };
}

/** The stored snapshot of one saved revision, or null when the revision or its formulation is not visible. */
export async function getRevisionSnapshot(db: Db, ctx: Ctx, id: string, revision: number): Promise<WorkingCopy | null> {
  if (!isUuid(id) || !Number.isInteger(revision) || revision < 1) return null;
  const [row] = await db
    .select({ snapshot: formulationRevisions.snapshot })
    .from(formulationRevisions)
    .innerJoin(formulations, eq(formulations.id, formulationRevisions.formulationId))
    .where(and(visible(ctx, id), eq(formulationRevisions.organizationId, ctx.organizationId), eq(formulationRevisions.revision, revision)))
    .limit(1);
  return row ? (row.snapshot as WorkingCopy) : null;
}

export type UpdateResult = { ok: true; version: number; updatedAt: string } | { ok: false; reason: "not_found" | "conflict"; currentVersion?: number };

/** Optimistic concurrency: the save only applies when expectedVersion matches the stored version. */
export async function updateFormulation(db: Db, ctx: Ctx, id: string, draft: FormulationDraft | WorkingCopy, expectedVersion: number): Promise<UpdateResult> {
  if (!isUuid(id)) return { ok: false, reason: "not_found" };
  const now = new Date();
  const wc: WorkingCopy = { ...stripHistory(draft), id, updatedAt: now.toISOString() };
  const rows = await db
    .update(formulations)
    .set({ ...columnsFrom(wc), workingCopy: wc, version: sql`${formulations.version} + 1`, updatedAt: now })
    .where(and(visible(ctx, id), eq(formulations.version, expectedVersion)))
    .returning({ version: formulations.version });
  if (rows.length) return { ok: true, version: rows[0].version, updatedAt: wc.updatedAt };
  const [existing] = await db.select({ version: formulations.version }).from(formulations).where(visible(ctx, id)).limit(1);
  return existing ? { ok: false, reason: "conflict", currentVersion: existing.version } : { ok: false, reason: "not_found" };
}

export async function archiveFormulation(db: Db, ctx: Ctx, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .update(formulations)
    .set({ archivedAt: new Date() })
    .where(visible(ctx, id))
    .returning({ id: formulations.id });
  if (rows.length) await audit(db, ctx, "formulation.archived", "formulation", id);
  return rows.length > 0;
}

/** Undo for archive. */
export async function restoreFormulation(db: Db, ctx: Ctx, id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const rows = await db
    .update(formulations)
    .set({ archivedAt: null })
    .where(and(eq(formulations.id, id), eq(formulations.organizationId, ctx.organizationId)))
    .returning({ id: formulations.id });
  if (rows.length) await audit(db, ctx, "formulation.restored", "formulation", id);
  return rows.length > 0;
}

/** Snapshots the stored working copy (not client-supplied data) as an immutable revision. */
export async function createRevision(db: Db, ctx: Ctx, id: string, note: string): Promise<DraftRevision | null> {
  if (!isUuid(id)) return null;
  return db.transaction(async (tx) => {
    const [row] = await tx.select({ workingCopy: formulations.workingCopy }).from(formulations).where(visible(ctx, id)).limit(1);
    if (!row) return null;
    const [{ last }] = await tx.select({ last: max(formulationRevisions.revision) }).from(formulationRevisions).where(eq(formulationRevisions.formulationId, id));
    const revision = (last ?? 0) + 1;
    const [rev] = await tx
      .insert(formulationRevisions)
      .values({
        formulationId: id,
        organizationId: ctx.organizationId,
        revision,
        note,
        snapshot: row.workingCopy,
        engineVersion: CALCULATION_ENGINE_VERSION,
        rulesetVersion: FDA_RULESET_VERSION,
        createdBy: ctx.userId,
      })
      .returning({ createdAt: formulationRevisions.createdAt });
    await audit(tx, ctx, "formulation.revision_saved", "formulation", id, { revision });
    return { revision, savedAt: rev.createdAt.toISOString(), note };
  });
}

/** Copies the working copy only; the source's revision history is never loaded. */
export async function duplicateFormulation(db: Db, ctx: Ctx, id: string): Promise<{ draft: FormulationDraft; version: number } | null> {
  const src = await loadWorkingCopy(db, ctx, id);
  if (!src) return null;
  const created = await createFormulation(db, ctx, { ...src.workingCopy, productName: `${src.workingCopy.productName || "Untitled"} (copy)` });
  await audit(db, ctx, "formulation.duplicated", "formulation", created.draft.id, { from: id });
  return created;
}
