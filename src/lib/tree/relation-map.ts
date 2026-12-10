/**
 * The ONLY place that knows how the Add Person UI maps to the relationships API.
 * The modal imports labels and calls buildRelationshipPayload; nothing else.
 *
 * !! The enum string values below are guesses for ParentRelationshipKind and
 * !! RelationshipStatus. Check schema.prisma and fix them in this file only.
 */

export type Relation =
  | "parent"
  | "partner"
  | "child"
  | "sibling"
  | "grandparent"
  | "grandchild"
  | "auntUncle"
  | "cousin"
  | "other";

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
  { id: "parent", label: "Parent", noun: "parent", direct: true },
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
  {
    id: "child",
    label: "Child",
    noun: "child",
    direct: true,
    subOptions: [
      { id: "biological", label: "Biological", noun: "child" },
      { id: "adopted", label: "Adopted", noun: "adopted child" },
      { id: "step", label: "Step", noun: "stepchild" },
      { id: "guardian", label: "Guardian", noun: "ward" },
    ],
  },
  { id: "sibling", label: "Sibling", noun: "sibling", direct: true },
  { id: "grandparent", label: "Grandparent", noun: "grandparent", direct: false },
  { id: "grandchild", label: "Grandchild", noun: "grandchild", direct: false },
  { id: "auntUncle", label: "Aunt/Uncle", noun: "aunt or uncle", direct: false },
  { id: "cousin", label: "Cousin", noun: "cousin", direct: false },
  { id: "other", label: "Other", noun: "connection", direct: false },
];

/** Sub-option chosen automatically when a relation is picked. */
export const DEFAULT_SUB_OPTION: Partial<Record<Relation, string>> = {
  child: "biological",
  partner: "married",
};

// ---- schema.prisma values (edit here if they differ) -----------------------
const PARENT_KIND: Record<string, string> = {
  biological: "BIOLOGICAL",
  adopted: "ADOPTED",
  step: "STEP",
  guardian: "GUARDIAN",
};
const STATUS_ENDED = "ENDED";

/**
 * Needs the OTHER type + label column on the backend (option B migration).
 * Set to false to go back to creating "Other" people without a link.
 */
export const OTHER_LINK_ENABLED = true;
export const OTHER_LABEL_MAX = 100;
// -----------------------------------------------------------------------------

export type CreateRelationshipPayload = {
  sourceNodeId: string;
  targetNodeId: string;
  type: "PARENT" | "SPOUSE" | "PARTNER" | "SIBLING" | "GUARDIAN" | "OTHER";
  /** Only for type OTHER, e.g. "godfather". */
  label?: string;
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
 * Returns null when the relation is not a single stored edge (grandparent,
 * grandchild, aunt/uncle, cousin) or when "other" is not enabled yet.
 */
export function buildRelationshipPayload(args: {
  relation: Relation;
  subOption?: string | null;
  connectedId: string;
  newId: string;
  /** Free-text description, only used for "other". */
  label?: string;
}): CreateRelationshipPayload | null {
  const { relation, subOption, connectedId, newId, label } = args;

  switch (relation) {
    case "parent":
      // source = parent, target = child
      return { sourceNodeId: newId, targetNodeId: connectedId, type: "PARENT" };

    case "child":
      return {
        sourceNodeId: connectedId,
        targetNodeId: newId,
        type: "PARENT",
        parentKind: PARENT_KIND[subOption ?? "biological"] ?? PARENT_KIND.biological,
      };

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

    case "other": {
      const text = label?.trim();
      if (!OTHER_LINK_ENABLED || !text) return null;
      return { sourceNodeId: connectedId, targetNodeId: newId, type: "OTHER", label: text };
    }

    default:
      return null;
  }
}
