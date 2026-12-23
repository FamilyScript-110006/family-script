import { UserStatus } from "@prisma/client";

import type { prisma } from "@/config/database";
import type { UserSearchResult } from "@/lib/tree/types";

type Db = typeof prisma;

export const USER_SEARCH_MIN_CHARS = 2;
export const USER_SEARCH_MAX_CHARS = 100;
const MAX_RESULTS = 8;

/**
 * Finds people for "Already on Family Script".
 *
 * Privacy: results never include an email. An email only matches EXACTLY
 * (case-insensitive), so the box can't be used to browse addresses by prefix.
 * Names match as a substring and usernames match exactly. Suspended users and the requester are excluded.
 *
 * FS ID ("FS-2048") is not searched: there is no such column yet. Add it to
 * `where.OR` below once the User model has one.
 *
 * city        = currentLocation on the user's own node (the one with linkedUserId = user.id).
 * mutualRelatives = people (by linkedUserId) who appear in a tree the requester owns
 *                   AND in a tree the candidate owns, excluding the two of them.
 */
export async function searchUsers(
  db: Db,
  requesterId: string,
  rawQuery: string,
): Promise<UserSearchResult[]> {
  const q = rawQuery.trim().slice(0, USER_SEARCH_MAX_CHARS);
  if (q.length < USER_SEARCH_MIN_CHARS) return [];

  const looksLikeEmail = q.includes("@") && !q.startsWith("@");

  const users = await db.user.findMany({
    where: {
      id: { not: requesterId },
      status: UserStatus.ACTIVE,
      ...(looksLikeEmail
        ? { email: { equals: q, mode: "insensitive" } }
        : { OR: [
            { name: { contains: q, mode: "insensitive" } },
            { username: { equals: q.replace(/^@/, ""), mode: "insensitive" } },
          ] }),
    },
    orderBy: { name: "asc" },
    take: MAX_RESULTS,
    select: { id: true, name: true, avatarUrl: true },
  });
  if (users.length === 0) return [];

  const ids = users.map((u) => u.id);

  // Trees owned by the requester and by each candidate.
  const trees = await db.tree.findMany({
    where: { ownerId: { in: [requesterId, ...ids] }, deletedAt: null },
    select: { id: true, ownerId: true },
  });
  const treeOwner = new Map(trees.map((t) => [t.id, t.ownerId]));

  const [linkedNodes, ownNodes] = await Promise.all([
    trees.length
      ? db.treeNode.findMany({
          where: {
            treeId: { in: trees.map((t) => t.id) },
            linkedUserId: { not: null },
            deletedAt: null,
          },
          select: { treeId: true, linkedUserId: true },
        })
      : Promise.resolve([]),
    db.treeNode.findMany({
      where: { linkedUserId: { in: ids }, deletedAt: null },
      select: { id: true, linkedUserId: true },
    }),
  ]);

  // linkedUserIds present in each owner's trees
  const relativesOf = new Map<string, Set<string>>();
  for (const n of linkedNodes) {
    const owner = treeOwner.get(n.treeId);
    if (!owner || !n.linkedUserId) continue;
    let set = relativesOf.get(owner);
    if (!set) relativesOf.set(owner, (set = new Set()));
    set.add(n.linkedUserId);
  }
  const mine = relativesOf.get(requesterId) ?? new Set<string>();

  // City from the candidate's own node's family profile.
  const nodeToUser = new Map<string, string>();
  for (const n of ownNodes) if (n.linkedUserId) nodeToUser.set(n.id, n.linkedUserId);
  const profiles = nodeToUser.size
    ? await db.familyProfile.findMany({
        where: { nodeId: { in: [...nodeToUser.keys()] }, currentLocation: { not: null } },
        select: { nodeId: true, currentLocation: true },
      })
    : [];
  const cityOf = new Map<string, string>();
  for (const p of profiles) {
    const uid = nodeToUser.get(p.nodeId);
    if (uid && p.currentLocation && !cityOf.has(uid)) cityOf.set(uid, p.currentLocation);
  }

  return users.map((u) => {
    const theirs = relativesOf.get(u.id) ?? new Set<string>();
    let mutual = 0;
    for (const id of theirs) if (id !== requesterId && id !== u.id && mine.has(id)) mutual++;
    return {
      id: u.id,
      name: u.name ?? "Unnamed",
      city: cityOf.get(u.id) ?? null,
      avatarUrl: u.avatarUrl ?? null,
      mutualRelatives: mutual,
    };
  });
}
