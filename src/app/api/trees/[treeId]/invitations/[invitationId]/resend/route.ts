import { NextRequest } from "next/server";

import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { invitationIdSchema, treeIdSchema } from "@/modules/tree/tree.validator";
import { prisma } from "@/config/database";

const treeService = new TreeService(new TreeRepository(prisma));
type RouteParams = { params: Promise<{ treeId: string; invitationId: string }> };

export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const resolvedParams = await params;
    const { treeId } = treeIdSchema.parse(resolvedParams);
    const { invitationId } = invitationIdSchema.parse(resolvedParams);
    const invitation = await treeService.resendContributorInvitation(
      treeId,
      invitationId,
      session.user.id,
    );

    return successResponse(
      {
        id: invitation.id,
        email: invitation.email,
        invitedUserId: invitation.invitedUserId,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
      "Invitation email resent successfully.",
    );
  } catch (error) {
    return handleApiError(error);
  }
}
