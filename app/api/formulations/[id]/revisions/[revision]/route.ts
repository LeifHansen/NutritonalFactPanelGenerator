import { handle, HttpError, requireAuth } from "@/lib/server/http";
import { getRevisionSnapshot } from "@/lib/server/repo";

export const runtime = "nodejs";

/** The stored snapshot of one saved revision. The history list itself carries no snapshots. */
export const GET = handle(async (_req: Request, { params }: { params: Promise<{ id: string; revision: string }> }) => {
  const { db, ctx } = await requireAuth();
  const { id, revision } = await params;
  const snapshot = await getRevisionSnapshot(db, ctx, id, Number(revision));
  if (!snapshot) throw new HttpError(404, "NOT_FOUND", "Revision not found.");
  return Response.json({ ok: true, snapshot });
});
