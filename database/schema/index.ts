/**
 * Phase 1 database schema (Drizzle ORM, PostgreSQL). Tables from spec §20 that Phase 1 needs;
 * the rest (laboratory_reports, regulatory_sources, compliance_*, import_templates, …) are
 * added in later migrations. All ids are UUIDs. Numeric nutrient/quantity values use
 * `numeric` (exact decimal), never float.
 */
import { sql } from "drizzle-orm";
import { boolean, integer, jsonb, numeric, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().default(sql`gen_random_uuid()`);
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
};

export const memberRole = pgEnum("member_role", ["owner", "editor", "reviewer", "viewer"]);
export const valueStatus = pgEnum("value_status", [
  "analytical", "supplier_declared", "database_derived", "calculated", "estimated",
  "explicit_zero", "below_detection_limit", "trace", "unknown", "not_applicable",
]);
export const verificationStatus = pgEnum("verification_status", [
  "verified_supplier", "confirmed_usda", "suggested_match", "user_provided", "lab_verified", "missing", "review_required",
]);
export const revisionStatus = pgEnum("revision_status", ["draft", "approved", "archived"]);
export const allergen = pgEnum("allergen", ["milk", "eggs", "fish", "crustacean_shellfish", "tree_nuts", "peanuts", "wheat", "soybeans", "sesame"]);
export const allergenPresence = pgEnum("allergen_presence", ["contains", "free_from", "unknown"]);

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name"),
  ...timestamps,
});

export const organizations = pgTable("organizations", {
  id: id(),
  name: text("name").notNull(),
  ...timestamps,
});

export const organizationMembers = pgTable("organization_members", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  userId: uuid("user_id").notNull().references(() => users.id),
  role: memberRole("role").notNull().default("owner"),
  ...timestamps,
}, (t) => [uniqueIndex("org_member_unique").on(t.organizationId, t.userId)]);

/** Ingredient identity. organizationId null = public (e.g. USDA-derived), shared across tenants. */
export const ingredients = pgTable("ingredients", {
  id: id(),
  organizationId: uuid("organization_id").references(() => organizations.id),
  commonName: text("common_name").notNull(),
  manufacturer: text("manufacturer"),
  manufacturerSku: text("manufacturer_sku"),
  usdaFdcId: integer("usda_fdc_id"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps,
});

/** Immutable once referenced by an approved formulation revision (enforced in service + trigger). */
export const ingredientVersions = pgTable("ingredient_versions", {
  id: id(),
  ingredientId: uuid("ingredient_id").notNull().references(() => ingredients.id),
  revision: integer("revision").notNull(),
  displayName: text("display_name").notNull(),
  declarationName: text("declaration_name"),
  densityGPerMl: numeric("density_g_per_ml"),
  densitySource: text("density_source"),
  brix: numeric("brix"),
  moisturePct: numeric("moisture_pct"),
  isAddedSugar: boolean("is_added_sugar"), // null = not yet classified (review required)
  isFlavor: boolean("is_flavor"),
  isPreservative: boolean("is_preservative"),
  isColorAdditive: boolean("is_color_additive"),
  isProcessingAid: boolean("is_processing_aid"),
  sourceType: text("source_type").notNull(), // usda | supplier | lab | user
  sourceDate: timestamp("source_date", { withTimezone: true }),
  verification: verificationStatus("verification").notNull().default("review_required"),
  locked: boolean("locked").notNull().default(false),
  notes: text("notes"),
  ...timestamps,
}, (t) => [uniqueIndex("ingredient_revision_unique").on(t.ingredientId, t.revision)]);

export const ingredientNutrients = pgTable("ingredient_nutrients", {
  id: id(),
  ingredientVersionId: uuid("ingredient_version_id").notNull().references(() => ingredientVersions.id),
  nutrientId: text("nutrient_id").notNull(),
  amount: numeric("amount"), // null when status is unknown
  unit: text("unit").notNull(),
  perValue: numeric("per_value").notNull(),
  perUnit: text("per_unit").notNull(),
  status: valueStatus("status").notNull(),
  analyticalMethod: text("analytical_method"),
  source: text("source"),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
}, (t) => [uniqueIndex("ingredient_nutrient_unique").on(t.ingredientVersionId, t.nutrientId)]);

export const ingredientAllergens = pgTable("ingredient_allergens", {
  id: id(),
  ingredientVersionId: uuid("ingredient_version_id").notNull().references(() => ingredientVersions.id),
  allergen: allergen("allergen").notNull(),
  presence: allergenPresence("presence").notNull(),
  sourceSpecificName: text("source_specific_name"), // e.g. tree nut species, fish species
  source: text("source"),
});

export const products = pgTable("products", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  name: text("name").notNull(),
  brand: text("brand"),
  sku: text("sku"),
  category: text("category").notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  ...timestamps,
});

export const formulations = pgTable("formulations", {
  id: id(),
  organizationId: uuid("organization_id").notNull().references(() => organizations.id),
  productId: uuid("product_id").notNull().references(() => products.id),
  name: text("name").notNull(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
  ...timestamps,
});

export const formulationRevisions = pgTable("formulation_revisions", {
  id: id(),
  formulationId: uuid("formulation_id").notNull().references(() => formulations.id),
  revision: integer("revision").notNull(),
  status: revisionStatus("status").notNull().default("draft"),
  yieldKind: text("yield_kind").notNull(), // volume | mass
  yieldValue: numeric("yield_value"),
  yieldUnit: text("yield_unit"),
  finishedDensityGPerMl: numeric("finished_density_g_per_ml"),
  notes: text("notes"),
  createdBy: uuid("created_by").references(() => users.id),
  approvedBy: uuid("approved_by").references(() => users.id),
  approvedAt: timestamp("approved_at", { withTimezone: true }),
  ...timestamps,
}, (t) => [uniqueIndex("formulation_revision_unique").on(t.formulationId, t.revision)]);

export const formulationIngredients = pgTable("formulation_ingredients", {
  id: id(),
  revisionId: uuid("revision_id").notNull().references(() => formulationRevisions.id),
  ingredientVersionId: uuid("ingredient_version_id").references(() => ingredientVersions.id), // null = unmatched
  sourceName: text("source_name").notNull(), // name as written on the batch sheet
  position: integer("position").notNull(),
  quantity: numeric("quantity").notNull(),
  unit: text("unit").notNull(),
});

export const processingAdjustments = pgTable("processing_adjustments", {
  id: id(),
  revisionId: uuid("revision_id").notNull().references(() => formulationRevisions.id),
  nutrientId: text("nutrient_id").notNull(),
  retainedFraction: numeric("retained_fraction").notNull(),
  justification: text("justification").notNull(),
});

export const packagingProfiles = pgTable("packaging_profiles", {
  id: id(),
  revisionId: uuid("revision_id").notNull().references(() => formulationRevisions.id),
  containerType: text("container_type").notNull(),
  containerVolume: numeric("container_volume").notNull(),
  containerUnit: text("container_unit").notNull(),
  labelAreaSqIn: numeric("label_area_sq_in"),
  servingOverrideMl: numeric("serving_override_ml"),
  servingOverrideJustification: text("serving_override_justification"),
});

/** Immutable snapshot of every input and output used to produce a result. */
export const calculationRuns = pgTable("calculation_runs", {
  id: id(),
  revisionId: uuid("revision_id").notNull().references(() => formulationRevisions.id),
  engineVersion: text("engine_version").notNull(),
  rulesetVersion: text("ruleset_version").notNull(),
  inputSnapshot: jsonb("input_snapshot").notNull(),
  resultSnapshot: jsonb("result_snapshot").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  ...timestamps,
});

export const labelExports = pgTable("label_exports", {
  id: id(),
  calculationRunId: uuid("calculation_run_id").notNull().references(() => calculationRuns.id),
  format: text("format").notNull(), // svg | pdf | png300 | png600 | json | csv
  isDraft: boolean("is_draft").notNull(),
  storageKey: text("storage_key").notNull(),
  sha256: text("sha256").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  ...timestamps,
});

export const auditEvents = pgTable("audit_events", {
  id: id(),
  organizationId: uuid("organization_id").references(() => organizations.id),
  userId: uuid("user_id").references(() => users.id),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id"),
  detail: jsonb("detail"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
