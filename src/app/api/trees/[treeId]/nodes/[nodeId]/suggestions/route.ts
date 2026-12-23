import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { readProfileSuggestionValue, profileSuggestionsBodySchema, parseProfileSuggestionValue, storeProfileSuggestionValue } from "@/modules/tree/profile-suggestions";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { nodeIdSchema, treeIdSchema } from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));
type RouteParams = { params: Promise<{ treeId: string; nodeId: string }> };

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const resolved = await params;
    const { treeId } = treeIdSchema.parse(resolved);
    const { nodeId } = nodeIdSchema.parse(resolved);
    await treeService.getTreeNode(treeId, nodeId, session.user.id);
    const access = await treeService.getProfileSuggestionAccess(treeId, session.user.id);
    if (!access.canReview && !access.canSuggest) {
      return successResponse({ access, suggestions: [] }, "Profile suggestions fetched successfully.");
    }

    const suggestions = await prisma.profileSuggestion.findMany({
      where: {
        treeId,
        nodeId,
        ...(access.canReview ? {} : { createdById: session.user.id }),
      },
      include: {
        createdBy: { select: { name: true } },
        reviewedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return successResponse({
      access,
      suggestions: suggestions.map(({ value, previousValue, ...suggestion }) => ({
        ...suggestion,
        value: readProfileSuggestionValue(value),
        previousValue: previousValue ? readProfileSuggestionValue(previousValue) : null,
      })),
    }, "Profile suggestions fetched successfully.");
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });

    const resolved = await params;
    const { treeId } = treeIdSchema.parse(resolved);
    const { nodeId } = nodeIdSchema.parse(resolved);
    const body = profileSuggestionsBodySchema.parse(await request.json());
    await treeService.assertCanSuggestProfile(treeId, session.user.id);
    await treeService.getTreeNode(treeId, nodeId, session.user.id);
    const tree = await treeService.getTreeById(treeId, session.user.id);

    const suggestions = body.suggestions.map(({ field, value }) => {
      if (field.startsWith("familyProfile.") && tree.type !== "FAMILY") {
        throw new Error("Family profile details can only be suggested for family trees.");
      }
      const parsedValue = parseProfileSuggestionValue(field, value);
      return {
        treeId,
        nodeId,
        field,
        value: storeProfileSuggestionValue(parsedValue),
        createdById: session.user.id,
      };
    });

    const created = await prisma.$transaction(
      suggestions.map((data) => prisma.profileSuggestion.create({ data })),
    );
    return successResponse({ submitted: created.length }, "Suggestions submitted for review.", 201);
  } catch (error) {
    return handleApiError(error);
  }
}
