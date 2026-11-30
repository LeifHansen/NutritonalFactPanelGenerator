import { handle, HttpError, requireAuth } from "@/lib/server/http";
import { duplicateFormulation } from "@/lib/server/repo";

export const runtime = "nodejs";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  const copy = await duplicateFormulation(db, ctx, (await params).id);
  if (!copy) throw new HttpError(404, "NOT_FOUND", "Formulation not found.");
  return Response.json({ ok: true, ...copy }, { status: 201 });
});
