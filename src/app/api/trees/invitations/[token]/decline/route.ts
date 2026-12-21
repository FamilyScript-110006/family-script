import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { invitationTokenSchema } from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { token } = invitationTokenSchema.parse(await params);
    await treeService.declineInvitation(token, session.user.id);
    return successResponse(null, "Invitation declined.");
  } catch (error) {
    return handleApiError(error);
  }
}
