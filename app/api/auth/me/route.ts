import { currentAccess } from "@/lib/server/billing";
import { handle, requireAuth } from "@/lib/server/http";
import { canEdit } from "@/lib/server/repo";

export const runtime = "nodejs";

export const GET = handle(async () => {
  const { db, ctx } = await requireAuth({ subscription: false });
  const billing = await currentAccess(db, ctx);
  return Response.json({ ok: true, user: { email: ctx.email, name: ctx.name }, organization: { id: ctx.organizationId, name: ctx.organizationName }, role: ctx.role, canEdit: canEdit(ctx.role), billing });
});
