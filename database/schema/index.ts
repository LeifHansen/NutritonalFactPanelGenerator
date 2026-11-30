/**
 * Phase 1 database schema (Drizzle ORM, PostgreSQL).
 *
 * Tenant isolation: every customer-owned row carries organization_id, and every query in
 * lib/server/repo.ts filters by the caller's organization. Immutable records (ingredient
 * versions, formulation revisions) are insert-only in the repository layer.
 *
 * Interim design: ingredient profiles and formulation snapshots are stored as JSONB documents
 * that mirror the calculation engine's input types exactly, so a revision can always be
 * recalculated. Normalized nutrient tables (ingredient_nutrients, calculation_results, …) from
 * spec §20 are planned once supplier documents and lab results land in Phase 2.
 */
import { sql } from "drizzle-orm";
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const memberRole = pgEnum("member_role", ["owner", "editor", "reviewer", "viewer"]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  /** scrypt$N$r$p$salt$hash (see lib/server/password.ts) */
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const organizationMembers = pgTable("organization_members", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: memberRole("role").notNull().default("owner"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("org_member_unique").on(t.organizationId, t.userId)]);

/** Server-side sessions. Only a SHA-256 hash of the cookie token is stored. */
export const sessions = pgTable("sessions", {
  id: id(),
  tokenHash: text("token_hash").notNull().unique(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

/** Ingredient identity within an organization's private library. */
export const ingredients = pgTable("ingredients", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  source: text("source").notNull(), // usda | custom
  usdaFdcId: integer("usda_fdc_id"),
  currentRevision: integer("current_revision").notNull().default(1),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("ingredients_org_idx").on(t.organizationId)]);

/** Immutable: a change creates a new revision. Profile mirrors IngredientProfile. */
export const ingredientVersions = pgTable("ingredient_versions", {
  id: id(),
  ingredientId: uuid("ingredient_id").notNull().references(() => ingredients.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  profile: jsonb("profile").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("ingredient_revision_unique").on(t.ingredientId, t.revision)]);

export const formulations = pgTable("formulations", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  productName: text("product_name").notNull().default(""),
  brand: text("brand").notNull().default(""),
  sku: text("sku").notNull().default(""),
  category: text("category").notNull(),
  /** Mutable working copy (FormulationDraft without history). */
  workingCopy: jsonb("working_copy").notNull(),
  /** Optimistic concurrency: incremented on every save. */
  version: integer("version").notNull().default(1),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("formulations_org_idx").on(t.organizationId)]);

/** Immutable snapshots of a formulation, including the ingredient versions it used. */
export const formulationRevisions = pgTable("formulation_revisions", {
  id: id(),
  formulationId: uuid("formulation_id").notNull().references(() => formulations.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id, { onDelete: "cascade" }),
  revision: integer("revision").notNull(),
  note: text("note").notNull().default(""),
  snapshot: jsonb("snapshot").notNull(),
  engineVersion: text("engine_version").notNull(),
  rulesetVersion: text("ruleset_version").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("formulation_revision_unique").on(t.formulationId, t.revision)]);

export const auditEvents = pgTable("audit_events", {
  id: id(),
  organizationId: uuid("organization_id").references(() => organizations.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  detail: jsonb("detail"),
  createdAt: createdAt(),
}, (t) => [index("audit_org_idx").on(t.organizationId)]);
