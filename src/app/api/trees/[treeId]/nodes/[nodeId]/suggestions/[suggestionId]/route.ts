import { Prisma } from "@prisma/client";
import { NextRequest } from "next/server";
import { z } from "zod";

import { prisma } from "@/config/database";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { errorResponse, successResponse } from "@/lib/api-response";
import {
  applyProfileSuggestion,
  getCurrentProfileSuggestionValue,
  isProfileSuggestionField,
  readProfileSuggestionValue,
  storeProfileSuggestionValue,
} from "@/modules/tree/profile-suggestions";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { nodeIdSchema, treeIdSchema } from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));
const reviewSchema = z.object({ status: z.enum(["APPROVED", "REJECTED"]) });
type RouteParams = { params: Promise<{ treeId: string; nodeId: string; suggestionId: string }> };

export async function PATCH(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const resolved = await params;
    const { treeId } = treeIdSchema.parse(resolved);
    const { nodeId } = nodeIdSchema.parse(resolved);
    const { suggestionId } = z.object({ suggestionId: z.cuid() }).parse(resolved);
    const { status } = reviewSchema.parse(await request.json());
    await treeService.assertCanEditTree(treeId, session.user.id, "review profile suggestions");
    await treeService.getTreeNode(treeId, nodeId, session.user.id);
    const tree = await treeService.getTreeById(treeId, session.user.id);

    const result = await prisma.$transaction(async (tx) => {
      const suggestion = await tx.profileSuggestion.findFirst({
        where: { id: suggestionId, treeId, nodeId },
      });
      if (!suggestion) return "not-found";
      if (suggestion.status !== "PENDING") return "already-reviewed";
      if (!isProfileSuggestionField(suggestion.field)) {
        throw new Error("The stored suggestion field is not supported.");
      }

      const previousValue = status === "APPROVED"
        ? await getCurrentProfileSuggestionValue(tx, treeId, nodeId, suggestion.field)
        : undefined;
      const updated = await tx.profileSuggestion.updateMany({
        where: { id: suggestionId, treeId, nodeId, status: "PENDING" },
        data: {
          status,
          reviewedById: session.user.id,
          reviewedAt: new Date(),
          ...(status === "APPROVED"
            ? { previousValue: storeProfileSuggestionValue(previousValue) }
            : {}),
        },
      });
      if (updated.count !== 1) return "already-reviewed";

      if (status === "APPROVED") {
        await applyProfileSuggestion(
          tx,
          treeId,
          nodeId,
          tree.type,
          suggestion.field,
          readProfileSuggestionValue(suggestion.value),
        );
      }
      return "updated";
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (result === "not-found") return errorResponse("Suggestion not found.", 404);
    if (result === "already-reviewed") return errorResponse("This suggestion has already been reviewed.", 409);
    return successResponse({ id: suggestionId, status }, "Profile suggestion reviewed successfully.");
  } catch (error) {
    return handleApiError(error);
  }
}
