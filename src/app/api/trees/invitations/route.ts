import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { prisma } from "@/config/database";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";

const treeService = new TreeService(new TreeRepository(prisma));

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const invitations = await treeService.getPendingInvitationsForUser(
      session.user.id,
      session.user.email,
    );
    return successResponse(invitations);
  } catch (error) {
    return handleApiError(error);
  }
}
