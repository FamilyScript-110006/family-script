import { NextRequest } from "next/server";

import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { invitationTokenSchema } from "@/modules/tree/tree.validator";
import { prisma } from "@/config/database";

const treeService = new TreeService(new TreeRepository(prisma));

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { token } = invitationTokenSchema.parse(await params);
    const details = await treeService.getInvitationDetails(token, session.user.id);
    return successResponse(details);
  } catch (error) {
    return handleApiError(error);
  }
}
