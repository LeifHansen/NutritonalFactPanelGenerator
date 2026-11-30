import { handle, HttpError, requireAuth } from "@/lib/server/http";
import { restoreFormulation } from "@/lib/server/repo";

export const runtime = "nodejs";

export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  if (!(await restoreFormulation(db, ctx, (await params).id))) throw new HttpError(404, "NOT_FOUND", "Formulation not found.");
  return Response.json({ ok: true });
});
