export type DerivedRelationship = { nodeId: string; label: string; viaMarriage: boolean };

function isDerivedRelationship(value: unknown): value is DerivedRelationship {
  if (!value || typeof value !== "object") return false;
  const relationship = value as Record<string, unknown>;
  return (
    typeof relationship.nodeId === "string" &&
    typeof relationship.label === "string" &&
    typeof relationship.viaMarriage === "boolean"
  );
}

export async function loadDerivedRelationships(
  treeId: string,
  nodeId: string,
): Promise<DerivedRelationship[]> {
  const response = await fetch(
    `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(nodeId)}/derived-relationships`,
    { credentials: "same-origin" },
  );
  const json = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(json?.message ?? "Could not load relationships.");
  }
  const relationships: unknown = json?.data?.relationships;
  if (!Array.isArray(relationships) || !relationships.every(isDerivedRelationship)) {
    throw new Error("The relationships response was invalid.");
  }
  return relationships;
}
