export type SiblingParent = { id: string; role: "Mother" | "Father"; shared: boolean };
export const parentKinds = { BIOLOGICAL: "Biological", ADOPTIVE: "Adoptive", STEP: "Step", FOSTER: "Foster" };
export type ParentKind = keyof typeof parentKinds;

export type Relation = "parent" | "child" | "partner" | "sibling";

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
    label: "Parent",
    noun: "parent",
    subOptions: [
      { id: "mother", label: "Mother", noun: "mother" },
      { id: "father", label: "Father", noun: "father" },
      { id: "parent", label: "Parent", noun: "parent" },
    ],
    direct: true,
  },
  {
    id: "child",
    label: "Child",
    noun: "child",
    subOptions: [
      { id: "BIOLOGICAL", label: "Biological", noun: "biological child" },
      { id: "ADOPTIVE", label: "Adopted", noun: "adopted child" },
      { id: "STEP", label: "Stepchild", noun: "stepchild" },
      { id: "FOSTER", label: "Foster", noun: "foster child" },
      { id: "unknown", label: "Unspecified", noun: "child" },
    ],
    direct: true,
  },
  {
    id: "partner",
    label: "Partner",
    noun: "partner",
    direct: true,
    subOptions: [
      { id: "married", label: "Married", noun: "spouse" },
      { id: "partnered", label: "Partnered", noun: "partner" },
      { id: "engaged", label: "Engaged", noun: "engaged partner" },
      { id: "separated", label: "Separated", noun: "separated spouse" },
      { id: "divorced", label: "Divorced", noun: "former spouse" },
      { id: "former", label: "Former partner", noun: "former partner" },
      { id: "deceased", label: "Widowed", noun: "late spouse" },
    ],
  },
  {
    id: "sibling",
    label: "Sibling",
    noun: "sibling",
    direct: true,
    subOptions: [
      { id: "unspecified", label: "Unspecified", noun: "sibling" },
      { id: "full", label: "Full sibling", noun: "full sibling" },
      { id: "half", label: "Half-sibling", noun: "half-sibling" },
      { id: "step", label: "Stepsibling", noun: "stepsibling" },
      { id: "adoptive", label: "Adoptive sibling", noun: "adoptive sibling" },
    ],
  },
];

/** Sub-option chosen automatically when a relation is picked. */
export const DEFAULT_SUB_OPTION: Partial<Record<Relation, string>> = {
  parent: "parent",
  child: "unknown",
  partner: "married",
  sibling: "unspecified",
};

export type CreateRelationshipPayload = {
  sourceNodeId: string;
  targetNodeId: string;
  type: "PARENT" | "SPOUSE" | "PARTNER" | "SIBLING";
  parentKind?: ParentKind;
  label?: string;
  siblingParents?: SiblingParent[];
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
  parentKind?: ParentKind;
  siblingParents?: SiblingParent[];
}): CreateRelationshipPayload | null {
  const { relation, subOption, connectedId, newId } = args;

  const label = getRelation(relation).subOptions?.find((o) => o.id === subOption)?.label;
  const pair = { sourceNodeId: connectedId, targetNodeId: newId };
  switch (relation) {
    case "parent":
      return {
        sourceNodeId: newId,
        targetNodeId: connectedId,
        type: "PARENT",
        label: label === "Parent" ? undefined : label,
        parentKind: args.parentKind,
      };
    case "child":
      return {
        ...pair,
        type: "PARENT",
        parentKind:
          subOption && Object.hasOwn(parentKinds, subOption) ? (subOption as ParentKind) : undefined,
      };
    case "partner": {
      const sub = subOption ?? "married";
      return {
        ...pair,
        type: ["partnered", "engaged", "former"].includes(sub) ? "PARTNER" : "SPOUSE",
        label,
        status: ["separated", "divorced", "former", "deceased"].includes(sub) ? "ENDED" : "ACTIVE",
      };
    }
    case "sibling":
      return {
        ...pair,
        type: "SIBLING",
        label: subOption === "unspecified" ? undefined : label,
        siblingParents: args.siblingParents,
      };
    default:
      return null;
  }
}
