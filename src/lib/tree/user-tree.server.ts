import "server-only";

import { prisma } from "@/config/database";
import { TreeRepository } from "@/modules/tree/tree.repository";

/**
 * Decides where a logged-in user belongs:
 *   new        -> no tree yet                 -> onboarding
 *   incomplete -> own tree exists, <2 people  -> onboarding (resumes)
 *   ready      -> a tree to show              -> /tree
 *
 * Which tree is shown, in order:
 *   1. the one named by ?treeId=, if the user owns it, is a member, or has an active full-tree grant
 *   2. the user's own tree, once it has 2+ people
 *   3. a tree the user was invited to (members skip onboarding)
 *
 * The tree screen provides a selector for all accessible trees once the user
 * has a finished owned tree or an accepted shared-tree grant.
 */
export type UserTreeState =
  | { status: "new" }
  | { status: "incomplete"; treeId: string; meNodeId: string | null }
  | { status: "ready"; treeId: string };

export async function getUserTreeState(
  userId: string,
  preferredTreeId?: string | null,
): Promise<UserTreeState> {
  const repo = new TreeRepository(prisma);
  const hasConnection = async (treeId:string) => !!(await prisma.treeConnection.findFirst({
    where:{userId,local:{treeId,deletedAt:null},remote:{deletedAt:null,tree:{isArchived:false,deletedAt:null,members:{some:{userId}}}}},
    select:{localId:true}
  }));

  // 1. explicit choice
  if (preferredTreeId) {
    const preferred = await repo.findAccessibleById(preferredTreeId, userId);
    if (preferred && (preferred.ownerId !== userId || (await repo.countNodes(preferred.id)) >= 2 || await hasConnection(preferred.id))) {
      return { status: "ready", treeId: preferred.id };
    }
  }

  // 2. own tree, if finished
  const owned = (await repo.findByOwner(userId)).find((t) => !t.isArchived) ?? null; // newest first
  const ownedNodes = owned ? await repo.findNodesByTree(owned.id) : []; // oldest first
  if (owned && (ownedNodes.length >= 2 || await hasConnection(owned.id))) return { status: "ready", treeId: owned.id };

  // 3. a tree the user joined
  const joined = (await repo.findByMember(userId)).find((t) => t.ownerId !== userId) ?? null;
  if (joined) return { status: "ready", treeId: joined.id };

  if (!owned) return { status: "new" };

  const ownedNodes = await repo.findNodesByTree(owned.id); // oldest first; incomplete trees have fewer than two
  const me = ownedNodes.find((n) => n.linkedUserId === userId) ?? ownedNodes[0] ?? null;
  return { status: "incomplete", treeId: owned.id, meNodeId: me?.id ?? null };
}
