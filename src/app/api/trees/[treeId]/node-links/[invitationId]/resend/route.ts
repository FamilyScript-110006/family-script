import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema } from "@/modules/tree/tree.validator";
import { z } from "zod";

const treeService = new TreeService(new TreeRepository(prisma));
const invitationIdSchema = z.object({ invitationId: z.cuid() });

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ treeId: string; invitationId: string }> },
) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const routeParams = await params;
    const { treeId } = treeIdSchema.parse(routeParams);
    const { invitationId } = invitationIdSchema.parse(routeParams);
    const invitation = await treeService.resendNodeLinkInvitation(
      treeId,
      invitationId,
      session.user.id,
    );

    return successResponse(
      { id: invitation.id, status: invitation.status, expiresAt: invitation.expiresAt },
      "Profile link request sent again.",
    );
  } catch (error) {
    return handleApiError(error);
  }
}
