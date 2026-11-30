import { assertSelectableCategory, handle, HttpError, readJson, requireAuth } from "@/lib/server/http";
import { archiveFormulation, getFormulation, updateFormulation } from "@/lib/server/repo";
import { updateFormulationSchema } from "@/lib/server/schemas";
import type { FormulationDraft } from "@/lib/formulation/draft";

export const runtime = "nodejs";
type Params = { params: Promise<{ id: string }> };

const notFound = () => new HttpError(404, "NOT_FOUND", "Formulation not found.");

export const GET = handle(async (req: Request, { params }: Params) => {
  const { db, ctx } = await requireAuth(req);
  const found = await getFormulation(db, ctx, (await params).id);
  if (!found) throw notFound();
  return Response.json({ ok: true, ...found });
});

export const PUT = handle(async (req: Request, { params }: Params) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  const { draft, expectedVersion } = await readJson(req, updateFormulationSchema);
  assertSelectableCategory(draft.category);
  const result = await updateFormulation(db, ctx, (await params).id, draft as unknown as FormulationDraft, expectedVersion);
  if (result.ok) return Response.json({ ok: true, version: result.version, updatedAt: result.updatedAt });
  if (result.reason === "conflict") throw new HttpError(409, "CONFLICT", "This formulation was changed in another tab or by someone else. Reload to see the latest version.");
  throw notFound();
});

/** Archive (reversible with POST …/restore). */
export const DELETE = handle(async (req: Request, { params }: Params) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  if (!(await archiveFormulation(db, ctx, (await params).id))) throw notFound();
  return Response.json({ ok: true });
});
