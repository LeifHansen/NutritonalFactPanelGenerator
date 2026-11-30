import { handle, HttpError, readJson, requireAuth } from "@/lib/server/http";
import { createRevision } from "@/lib/server/repo";
import { revisionSchema } from "@/lib/server/schemas";

export const runtime = "nodejs";

/** Saves the stored working copy as an immutable revision. Save the draft first. */
export const POST = handle(async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { db, ctx } = await requireAuth(req, { write: true });
  const { note } = await readJson(req, revisionSchema);
  const revision = await createRevision(db, ctx, (await params).id, note || "Saved revision");
  if (!revision) throw new HttpError(404, "NOT_FOUND", "Formulation not found.");
  return Response.json({ ok: true, revision }, { status: 201 });
});
