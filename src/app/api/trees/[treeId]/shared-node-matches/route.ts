import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import {
  sharedNodeMatchDecisionSchema,
  treeIdSchema,
} from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));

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
    const decision = sharedNodeMatchDecisionSchema.parse(await request.json());
    const result = await treeService.reviewSharedNodeMatch(
      treeId,
      session.user.id,
      decision,
    );
    return successResponse(result, "Shared relative match saved.");
  } catch (error) {
    return handleApiError(error);
  }
}
