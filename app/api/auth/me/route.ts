import { handle, requireAuth } from "@/lib/server/http";
import { canEdit } from "@/lib/server/repo";

export const runtime = "nodejs";

export const GET = handle(async () => {
  const { ctx } = await requireAuth();
  return Response.json({ ok: true, user: { email: ctx.email, name: ctx.name }, organization: { id: ctx.organizationId, name: ctx.organizationName }, role: ctx.role, canEdit: canEdit(ctx.role) });
});
