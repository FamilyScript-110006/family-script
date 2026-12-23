import type { RelationshipLine } from "./layout";

export type LineStyle = {
  label: string;
  color: string;
  dash?: [number, number];
  double?: boolean;
};

export const relationshipLines: Record<RelationshipLine, LineStyle> = {
  parent: { label: "Biological or unspecified parent–child", color: "#eddcca" },
  married: { label: "Married couple", color: "#e5b65f", double: true },
  partner: { label: "Unmarried partners", color: "#e38da7" },
  former: {
    label: "Former or separated partners",
    color: "#df8aa5",
    dash: [9, 6],
  },
  adoptive: { label: "Adoptive parent", color: "#c8a5ed", dash: [9, 5] },
  step: { label: "Stepparent", color: "#67d4c1", dash: [7, 5] },
  foster: { label: "Foster parent", color: "#8ac8ff", dash: [1, 6] },
  guardian: { label: "Guardian", color: "#f4b34e", dash: [1, 5] },
  other: {
    label: "Chosen family, godparent or other",
    color: "#93d59e",
    dash: [1, 6],
  },
  sibling: { label: "Direct sibling link", color: "#c9b4a9" },
  inferred: { label: "Inferred connection", color: "#bda5b6", dash: [4, 5] },
};
