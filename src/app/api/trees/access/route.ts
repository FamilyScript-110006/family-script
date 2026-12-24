import { z } from "zod";
import { prisma } from "@/config/database";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { errorResponse, successResponse } from "@/lib/api-response";
import { getUserTreeState } from "@/lib/tree/user-tree.server";
import { treeIdSchema } from "@/modules/tree/tree.validator";

const profile = { id: true, name: true, email: true, avatarUrl: true } as const;

function managedTree(id: string, userId: string) {
  return {
    id,
    isArchived: false,
    OR: [
      { ownerId: userId },
      { members: { some: { userId, role: "ADMIN" as const } } },
    ],
  };
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) return errorResponse("Unauthorized", 401);
    const userId = session.user.id;
    let treeId = new URL(request.url).searchParams.get("treeId");
    if (!treeId) {
      const state = await getUserTreeState(userId);
      if (state.status !== "ready")
        return errorResponse(
          "Finish setting up your tree before inviting family.",
          404,
        );
      treeId = state.treeId;
    }
    treeIdSchema.parse({ treeId });
    const tree = await prisma.tree.findFirst({
      where: managedTree(treeId, userId),
      select: {
        id: true,
        name: true,
        owner: { select: profile },
        members: {
          select: { role: true, user: { select: profile } },
          orderBy: { joinedAt: "asc" },
        },
        invitations: {
          where: { status: "PENDING", revokedAt: null, expiresAt: { gt: new Date() } },
          select: {
            id: true,
            kind: true,
            email: true,
            role: true,
            invitedUser: { select: { id: true, name: true, avatarUrl: true } },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });
    if (!tree)
      return errorResponse(
        "Only the tree owner or an admin can manage invitations.",
        403,
      );
    const response = successResponse({
      id: tree.id,
      name: tree.name,
      userId,
      people: [
        { ...tree.owner, role: "OWNER" },
        ...tree.members
          .filter((m) => m.user.id !== tree.owner.id)
          .map((m) => ({ ...m.user, role: m.role })),
        ...tree.invitations.map((i) => ({
          id: i.id,
          kind: i.kind,
          invitedUserId: i.invitedUser?.id,
          email: i.email,
          name: i.invitedUser?.name ?? i.email ?? "Guest",
          avatarUrl: i.invitedUser?.avatarUrl,
          role: i.role,
          pending: true,
        })),
      ],
    });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

const pendingRole = treeIdSchema.extend({
  invitationId: z.cuid(),
  role: z.enum(["VIEWER", "CONTRIBUTOR", "EDITOR"]),
});

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session) return errorResponse("Unauthorized", 401);
    const { treeId, invitationId, role } = pendingRole.parse(
      await request.json(),
    );
    const result = await prisma.invitation.updateMany({
      where: {
        id: invitationId,
        tree: managedTree(treeId, session.user.id),
        status: "PENDING",
        expiresAt: { gt: new Date() },
        role: { in: ["VIEWER", "CONTRIBUTOR", "EDITOR"] },
      },
      data: { role },
    });
    if (!result.count)
      return errorResponse("This invitation can no longer be changed.", 409);
    return successResponse({ role });
  } catch (error) {
    return handleApiError(error);
  }
}
