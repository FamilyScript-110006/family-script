import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema } from "@/modules/tree/tree.validator";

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
    const data = await treeService.getTreeData(treeId, session.user.id);
    return successResponse(data, "Tree data fetched successfully.");
  } catch (error) {
    return handleApiError(error);
  }
}
