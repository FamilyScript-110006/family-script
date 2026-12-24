import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { inviteNodeLinkSchema, treeIdSchema } from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ treeId: string }> },
) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { treeId } = treeIdSchema.parse(await params);
    const links = await treeService.getNodeLinkShares(treeId, session.user.id);
    return successResponse(links);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ treeId: string }> },
) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { treeId } = treeIdSchema.parse(await params);
    const data = inviteNodeLinkSchema.parse(await request.json());
    const invitation = await treeService.inviteNodeLink(treeId, session.user.id, data);

    return successResponse(
      {
        id: invitation.id,
        invitedUserId: invitation.invitedUserId,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
      },
      "Profile link request sent successfully.",
      201,
    );
  } catch (error) {
    return handleApiError(error);
  }
}
