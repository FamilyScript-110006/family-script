type NodeId = { id: string };
type Relationship = {
  sourceNodeId: string;
  targetNodeId: string;
  type: string;
};

export function filterByGenerationDepth<TNode extends NodeId, TRelationship extends Relationship>(
  nodes: TNode[],
  relationships: TRelationship[],
  rootNodeId: string,
  depth: number,
) {
  const adjacency = new Map<string, Array<{ id: string; delta: number }>>();
  const connect = (from: string, to: string, delta: number) => {
    const edges = adjacency.get(from) ?? [];
    edges.push({ id: to, delta });
    adjacency.set(from, edges);
  };

  for (const relationship of relationships) {
    if (relationship.type === "PARENT") {
      connect(relationship.sourceNodeId, relationship.targetNodeId, 1);
      connect(relationship.targetNodeId, relationship.sourceNodeId, -1);
    } else if (["SIBLING", "SPOUSE", "PARTNER"].includes(relationship.type)) {
      connect(relationship.sourceNodeId, relationship.targetNodeId, 0);
      connect(relationship.targetNodeId, relationship.sourceNodeId, 0);
    }
  }

  const generations = new Map<string, number>([[rootNodeId, 0]]);
  const queue = [rootNodeId];
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const currentId = queue[cursor];
    const currentGeneration = generations.get(currentId)!;

    for (const edge of adjacency.get(currentId) ?? []) {
      if (generations.has(edge.id)) continue;
      generations.set(edge.id, currentGeneration + edge.delta);
      queue.push(edge.id);
    }
  }

  const includedIds = new Set(
    [...generations]
      .filter(([, generation]) => Math.abs(generation) <= depth)
      .map(([id]) => id),
  );
  includedIds.add(rootNodeId);

  return {
    nodes: nodes.filter((node) => includedIds.has(node.id)),
    relationships: relationships.filter(
      (relationship) =>
        includedIds.has(relationship.sourceNodeId) &&
        includedIds.has(relationship.targetNodeId),
    ),
  };
}
