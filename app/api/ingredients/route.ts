import { handle, readJson, requireAuth } from "@/lib/server/http";
import { listIngredients, saveIngredient } from "@/lib/server/repo";
import { ingredientProfileSchema } from "@/lib/server/schemas";
import type { IngredientProfile } from "@/lib/formulation/draft";

export const runtime = "nodejs";

export const GET = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth(req);
  return Response.json({ ok: true, ingredients: await listIngredients(db, ctx) });
});

/** Creates an ingredient, or a new immutable revision when the id already belongs to this organization. */
export const POST = handle(async (req: Request) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  const profile = (await readJson(req, ingredientProfileSchema)) as unknown as IngredientProfile;
  return Response.json({ ok: true, ingredient: await saveIngredient(db, ctx, profile) }, { status: 201 });
});
