import { NextRequest } from "next/server";

import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema, updateTreeLayoutSchema } from "@/modules/tree/tree.validator";
import { prisma } from "@/config/database";

const treeService = new TreeService(new TreeRepository(prisma));
type RouteParams = { params: Promise<{ treeId: string }> };

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { treeId } = treeIdSchema.parse(await params);
    const offsets = await treeService.getTreeLayoutOffsets(treeId, session.user.id);
    return successResponse(
      { offsets: offsets ?? {}, exists: offsets !== null },
      "Tree layout fetched successfully.",
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { treeId } = treeIdSchema.parse(await params);
    const offsets = updateTreeLayoutSchema.parse(await request.json());
    const saved = await treeService.saveTreeLayoutOffsets(treeId, session.user.id, offsets);
    return successResponse(saved.offsets, "Tree layout saved successfully.");
  } catch (error) {
    return handleApiError(error);
  }
}
