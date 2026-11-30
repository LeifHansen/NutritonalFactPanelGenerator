import { handle, HttpError, requireAuth } from "@/lib/server/http";
import { deleteIngredient, getIngredientRevisions } from "@/lib/server/repo";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

/** All revisions, newest first. */
export const GET = handle(async (req: Request, { params }: Params) => {
  const { db, ctx } = await requireAuth(req);
  const revisions = await getIngredientRevisions(db, ctx, (await params).id);
  if (!revisions) throw new HttpError(404, "NOT_FOUND", "Ingredient not found.");
  return Response.json({ ok: true, revisions });
});

export const DELETE = handle(async (req: Request, { params }: Params) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  if (!(await deleteIngredient(db, ctx, (await params).id))) throw new HttpError(404, "NOT_FOUND", "Ingredient not found.");
  return Response.json({ ok: true });
});
