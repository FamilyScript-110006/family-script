import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema } from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ treeId: string; invitationId: string }> },
) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { treeId, invitationId } = await params;
    const { treeId: validTreeId } = treeIdSchema.parse({ treeId });
    await treeService.revokeNodeLinkHostAccess(
      validTreeId,
      invitationId,
      session.user.id,
    );
    return successResponse(null, "Access to your tree was revoked.");
  } catch (error) {
    return handleApiError(error);
  }
}
