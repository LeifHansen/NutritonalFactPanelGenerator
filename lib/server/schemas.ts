import { z } from "zod";

/**
 * Structural validation of client payloads. The calculation engine re-validates every value it
 * uses (Decimal parsing, unit checks), so these schemas focus on shape and size limits.
 */
const str = (max = 500) => z.string().max(max);
const unit = z.string().max(16);

const nutrientValue = z.object({
  amount: z.union([z.string().max(40), z.number(), z.null()]),
  per: z.object({ value: z.union([z.string().max(40), z.number()]), unit }),
  status: str(40),
}).passthrough();

export const ingredientProfileSchema = z.object({
  id: str(100),
  name: z.string().trim().min(1).max(200),
  source: z.enum(["usda", "custom"]),
  fdcId: z.number().int().positive().optional(),
  addedSugar: z.enum(["added", "not_added", "unknown"]),
  verification: str(40),
  nutrients: z.record(z.string().max(40), nutrientValue),
  revision: z.number().int().nonnegative(),
  updatedAt: str(40),
}).passthrough();

const draftLine = z.object({
  lineId: str(100),
  name: str(300),
  quantity: str(40),
  unit: z.union([unit, z.literal("")]),
  profile: ingredientProfileSchema.optional(),
}).passthrough();

export const formulationDraftSchema = z.object({
  id: str(100),
  productName: str(200),
  brand: str(200),
  sku: str(100),
  category: str(60),
  notes: str(5000),
  finishedYield: z.object({ kind: z.enum(["volume", "mass"]), value: str(40), unit, finishedDensityGPerMl: str(40) }),
  container: z.object({ type: str(40), value: str(40), unit, word: str(40) }),
  energyMethod: str(60),
  lines: z.array(draftLine).max(200),
  labeling: z.object({ statementOverride: str(5000).optional(), twoPercentRule: z.boolean().optional(), labelWidthIn: str(10).optional() }).optional(),
  isSample: z.boolean().optional(),
  createdAt: str(40),
  updatedAt: str(40),
  history: z.array(z.unknown()).optional(),
}).passthrough();

export const updateFormulationSchema = z.object({ draft: formulationDraftSchema, expectedVersion: z.number().int().positive() });
export const revisionSchema = z.object({ note: z.string().trim().max(500).default("") });
