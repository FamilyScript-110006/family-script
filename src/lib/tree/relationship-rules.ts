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
export function wouldCreateParentCycle(edges: EdgeLike[], parentId: string, childId: string): boolean {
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

/** Only add the parent links explicitly selected in the sibling form. */
export function planSiblingParents(
  edges: (EdgeLike & { label?: string | null })[],
  source: string,
  target: string,
  parents: import("./relation-map").SiblingParent[],
  label?: string,
) {
  const additions: (EdgeLike & { label: string })[] = [];
  const graph = [...edges];
  if (
    new Set(parents.map((p) => p.id)).size !== parents.length ||
    new Set(parents.map((p) => p.role)).size !== parents.length
  ) {
    throw new Error("Select different people for mother and father.");
  }
  for (const parent of parents) {
    if (parent.id === source || parent.id === target) {
      throw new Error("A sibling cannot be selected as a parent.");
    }
    for (const child of parent.shared ? [source, target] : [target]) {
      const existing = graph.find(
        (e) => e.type === "PARENT" && e.sourceNodeId === parent.id && e.targetNodeId === child,
      );
      if (existing) {
        if (existing.label && existing.label !== parent.role)
          throw new Error("Check the selected parent roles.");
        continue;
      }
      const edge = { sourceNodeId: parent.id, targetNodeId: child, type: "PARENT", label: parent.role };
      const error = validateNewEdge(graph, edge);
      if (error) throw new Error(error);
      graph.push(edge);
      additions.push(edge);
    }
  }
  if (wouldCreateParentCycle(graph, source, target) || wouldCreateParentCycle(graph, target, source)) {
    throw new Error("An ancestor and descendant cannot be linked as siblings.");
  }
  const parentsOf = (id: string) =>
    new Set(graph.filter((e) => e.type === "PARENT" && e.targetNodeId === id).map((e) => e.sourceNodeId));
  const first = parentsOf(source);
  const second = parentsOf(target);
  const shared = [...second].filter((id) => first.has(id)).length;
  if (label === "Half-sibling" && (shared > 1 || (shared === 0 && second.size >= 2))) {
    throw new Error("Choose one shared parent for half-siblings.");
  }
  if (label === "Full sibling" && second.size >= 2 && shared < 2) {
    throw new Error("Choose both shared parents for full siblings.");
  }
  return additions;
}
