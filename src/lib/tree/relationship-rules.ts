/**
 * Pure rules for a new relationship edge. Used by BOTH the server
 * (TreeService.createRelationship) and the Connect modal, so the two can't
 * drift apart. No imports from Prisma or React on purpose.
 */

export type EdgeLike = { sourceNodeId: string; targetNodeId: string; type: string };

export const SELF_LINK_MESSAGE = "A person can't be connected to themselves.";
export const DUPLICATE_EDGE_MESSAGE = "This relationship already exists.";
export const PARENT_CYCLE_MESSAGE =
  "That would make someone their own ancestor. Check which person is the parent.";

/**
 * Adding "parentId is a parent of childId" creates a cycle when parentId is
 * already a descendant of childId. PARENT edges run parent (source) -> child (target).
 */
export function wouldCreateParentCycle(
  edges: EdgeLike[],
  parentId: string,
  childId: string,
): boolean {
  const childrenOf = new Map<string, string[]>();
  for (const e of edges) {
    if (e.type !== "PARENT") continue;
    const list = childrenOf.get(e.sourceNodeId);
    if (list) list.push(e.targetNodeId);
    else childrenOf.set(e.sourceNodeId, [e.targetNodeId]);
  }

  const seen = new Set<string>([childId]);
  const queue = [childId];
  while (queue.length) {
    const current = queue.pop()!;
    if (current === parentId) return true;
    for (const next of childrenOf.get(current) ?? []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

/** Same type between the same two people, in either direction (matches the service). */
export function hasDuplicateEdge(edges: EdgeLike[], edge: EdgeLike): boolean {
  return edges.some(
    (e) =>
      e.type === edge.type &&
      ((e.sourceNodeId === edge.sourceNodeId && e.targetNodeId === edge.targetNodeId) ||
        (e.sourceNodeId === edge.targetNodeId && e.targetNodeId === edge.sourceNodeId)),
  );
}

/** Returns the first problem with adding `edge`, or null when it is fine. */
export function validateNewEdge(edges: EdgeLike[], edge: EdgeLike): string | null {
  if (edge.sourceNodeId === edge.targetNodeId) return SELF_LINK_MESSAGE;
  if (hasDuplicateEdge(edges, edge)) return DUPLICATE_EDGE_MESSAGE;
  if (edge.type === "PARENT" && wouldCreateParentCycle(edges, edge.sourceNodeId, edge.targetNodeId)) {
    return PARENT_CYCLE_MESSAGE;
  }
  return null;
}
