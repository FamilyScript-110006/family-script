import { invitationSender } from "@/lib/username";
import { z } from "zod";
import { prisma } from "@/config/database";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { errorResponse, successResponse } from "@/lib/api-response";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { invitationIdSchema } from "@/modules/tree/tree.validator";

function pendingFor(user: { id: string; email: string }) {
  return {
    revokedAt: null,
    status: "PENDING" as const,
    expiresAt: { gt: new Date() },
    OR: [
      { invitedUserId: user.id },
      { invitedUserId: null, email: { equals: user.email.trim(), mode: "insensitive" as const } },
    ],
    tree: {
      deletedAt: null,
      isArchived: false,
      ownerId: { not: user.id },
      members: { none: { userId: user.id } },
    },
  };
}

// Count the longest parent chain without returning family members to an invitee.
function generations(count: number, links: { sourceNodeId: string; targetNodeId: string }[]) {
  const children = new Map<string, string[]>();
  const incoming = new Map<string, number>();
  for (const { sourceNodeId: parent, targetNodeId: child } of links) {
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent)!.push(child);
    incoming.set(child, (incoming.get(child) ?? 0) + 1);
  }
  let layer = [...children.keys()].filter((id) => !incoming.has(id));
  let depth = 0;
  while (layer.length) {
    depth++;
    const next: string[] = [];
    for (const parent of layer) {
      for (const child of children.get(parent) ?? []) {
        const remaining = incoming.get(child)! - 1;
        incoming.set(child, remaining);
        if (!remaining) next.push(child);
      }
    }
    layer = next;
  }
  return depth || (count ? 1 : 0);
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) return errorResponse("Unauthorized", 401);
    const invitations = await prisma.invitation.findMany({
      where: pendingFor(session.user),
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        kind: true,
        token: true,
        role: true,
        expiresAt: true,
        invitedBy: { select: { name: true, username: true, avatarUrl: true } },
        tree: {
          select: {
            name: true,
            coverImageUrl: true,
            _count: { select: { nodes: { where: { deletedAt: null } } } },
            relationships: {
              where: { type: "PARENT", sourceNode: { deletedAt: null }, targetNode: { deletedAt: null } },
              select: { sourceNodeId: true, targetNodeId: true },
            },
          },
        },
      },
    });
    const items = invitations.map(({ id, kind, token, role, expiresAt, invitedBy, tree }) => ({
        id,
        role,
        expiresAt,
        reviewPath: kind === "NODE_LINK" ? "/invitations/tree/" + encodeURIComponent(token) : null,
        inviter: invitationSender(invitedBy),
        treeName: tree.name,
        image: tree.coverImageUrl || invitedBy.avatarUrl,
        people: tree._count.nodes,
        generations: generations(tree._count.nodes, tree.relationships),
      }));
    const includeUpdates = new URL(request.url).searchParams.has("updates");
    const updates = includeUpdates ? await prisma.notification.findMany({
      where: { userId: session.user.id, entityType: "TREE_SIGNUP", isRead: false, deletedAt: null },
      select: { id: true, title: true, message: true, entityId: true },
      orderBy: { createdAt: "desc" },
    }) : [];
    const response = includeUpdates ? successResponse({ items, updates }) : successResponse(items);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

const decision = invitationIdSchema.extend({ action: z.enum(["accept", "decline"]) });

export async function POST(request: Request) {
  try {
    const session = await getSession();
    if (!session) return errorResponse("Unauthorized", 401);
    const { invitationId, action } = decision.parse(await request.json());
    const where = { id: invitationId, ...pendingFor(session.user) };
    const unavailable = () => errorResponse("This invitation is no longer available.", 410);
    if (action === "decline") {
      const result = await prisma.invitation.updateMany({ where, data: { status: "REJECTED" } });
      return result.count ? successResponse({ declined: true }) : unavailable();
    }
    const invitation = await prisma.invitation.findFirst({ where, select: { token: true } });
    if (!invitation) return unavailable();
    const service = new TreeService(new TreeRepository(prisma));
    const member = await service.acceptInvitation(invitation.token, session.user.id);
    return successResponse({ treeId: member.treeId });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session) return errorResponse("Unauthorized", 401);
    const { id } = z.object({ id: z.string().startsWith("joined-").max(100) }).parse(await request.json());
    await prisma.notification.updateMany({
      where: { id, userId: session.user.id, entityType: "TREE_SIGNUP", isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return successResponse({ read: true });
  } catch (error) {
    return handleApiError(error);
  }
}
