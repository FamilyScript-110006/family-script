/**
 * The ONLY place that knows how the Add Person UI maps to the relationships API.
 * The modal imports labels and calls buildRelationshipPayload; nothing else.
 *
 * !! The enum string values below are guesses for ParentRelationshipKind and
 * !! RelationshipStatus. Check schema.prisma and fix them in this file only.
 */

export type Relation = "parent" | "partner" | "sibling";

export type SubOption = {
  id: string;
  label: string;
  /** Word used in the preview sentence, e.g. "spouse". */
  noun: string;
};

export type RelationDef = {
  id: Relation;
  label: string;
  /** Word used in the preview sentence when no sub-option is chosen. */
  noun: string;
  subOptions?: SubOption[];
  /** false = not stored directly; needs an intermediate person (step 2 / Slice 5). */
  direct: boolean;
};

export const RELATIONS: RelationDef[] = [
  {
    id: "parent",
    label: "Parent / Child",
    noun: "parent",
    direct: true,
    subOptions: [
      { id: "parent", label: "Parent", noun: "parent" },
      { id: "child", label: "Child", noun: "child" },
    ],
  },
  {
    id: "partner",
    label: "Partner",
    noun: "partner",
    direct: true,
    subOptions: [
      { id: "married", label: "Married", noun: "spouse" },
      { id: "partnered", label: "Partnered", noun: "partner" },
      { id: "former", label: "Former", noun: "former partner" },
    ],
  },
  { id: "sibling", label: "Sibling", noun: "sibling", direct: true },
];

/** Sub-option chosen automatically when a relation is picked. */
export const DEFAULT_SUB_OPTION: Partial<Record<Relation, string>> = {
  parent: "parent",
  partner: "married",
};

// ---- schema.prisma values (edit here if they differ) -----------------------
const STATUS_ENDED = "ENDED";
// -----------------------------------------------------------------------------

export type CreateRelationshipPayload = {
  sourceNodeId: string;
  targetNodeId: string;
  type: "PARENT" | "SPOUSE" | "PARTNER" | "SIBLING";
  parentKind?: string;
  status?: string;
  startDate?: string;
  endDate?: string;
  notes?: string;
};

export function getRelation(id: Relation): RelationDef {
  return RELATIONS.find((r) => r.id === id)!;
}

/** Noun for the preview sentence: "child", "spouse", "stepchild"... */
export function relationNoun(relation: Relation | null, subOption?: string | null): string {
  if (!relation) return "relative";
  const def = getRelation(relation);
  return def.subOptions?.find((s) => s.id === subOption)?.noun ?? def.noun;
}

/**
 * Builds the body for POST /api/trees/[treeId]/relationships.
 * Returns null only for an unsupported relation value.
 */
export function buildRelationshipPayload(args: {
  relation: Relation;
  subOption?: string | null;
  connectedId: string;
  newId: string;
}): CreateRelationshipPayload | null {
  const { relation, subOption, connectedId, newId } = args;

  switch (relation) {
    case "parent":
      return subOption === "child"
        ? { sourceNodeId: connectedId, targetNodeId: newId, type: "PARENT" }
        : { sourceNodeId: newId, targetNodeId: connectedId, type: "PARENT" };

    case "partner": {
      const sub = subOption ?? "married";
      return {
        sourceNodeId: connectedId,
        targetNodeId: newId,
        type: sub === "partnered" ? "PARTNER" : "SPOUSE",
        ...(sub === "former" ? { status: STATUS_ENDED } : {}),
      };
    }

    case "sibling":
      return { sourceNodeId: connectedId, targetNodeId: newId, type: "SIBLING" };

    default:
      return null;
  }
}
