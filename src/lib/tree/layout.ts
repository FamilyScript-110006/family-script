import type { ApiNode, ApiRelationship, TreeFilter } from "./types";

export const NODE_R = 35;
export const ROW_GAP = 296;
export const COL_GAP = 172;
/** true: father's family on the left, mother's on the right. false: the other way round. */
export const FATHER_ON_LEFT = true;

export type Person = {
  id: string;
  name: string;
  years: string;
  gender: string | null;
  avatarUrl: string | null;
  fallbackAvatarUrl?: string | null;
  deceased: boolean;
  isMe: boolean;
  gen: number; // 0 = oldest row
  /** -1 = left, 0 = centre, 1 = right. */
  side: -1 | 0 | 1;
  x: number;
  y: number;
};

export type RelationshipLine = "parent" | "adoptive" | "step" | "foster" | "guardian" |
  "married" | "partner" | "former" | "other" | "sibling" | "inferred";

function parentLine(link: ApiRelationship): RelationshipLine {
  if (link.type === "GUARDIAN") return "guardian";
  if (link.parentKind === "ADOPTIVE") return "adoptive";
  if (link.parentKind === "STEP") return "step";
  if (link.parentKind === "FOSTER") return "foster";
  return "parent";
}

export type Edge = {
  line: RelationshipLine;
  id: string;
  from: string;
  to: string;
  kind: "blood" | "partner" | "sibling" | "other";
  /** Text drawn on the line (OTHER links only). */
  label?: string;
};

export type TreeModel = {
  people: Person[];
  edges: Edge[];
  meId: string | null;
  meGen: number;
  hasVisibleMe: boolean;
  parentsOf: Map<string, string[]>;
  childrenOf: Map<string, string[]>;
  spousesOf: Map<string, string[]>;
  siblingPairs: [string, string][];
  fatherId: string | null;
  motherId: string | null;
};

export type DerivedGraphEdge = {
  id: string;
  source: string;
  target: string;
  label: string;
};

export type LayoutConnectorNode = {
  id: string;
  gender: string | null;
};

function push(m: Map<string, string[]>, k: string, v: string) {
  const arr = m.get(k);
  if (arr) {
    if (!arr.includes(v)) arr.push(v);
  } else m.set(k, [v]);
}

function yearOf(d: string | null) {
  if (!d) return null;
  const y = new Date(d).getUTCFullYear();
  return Number.isFinite(y) ? y : null;
}

export function isPersonDeceased(node: Pick<ApiNode, "isLiving" | "deathDate">) {
  return node.isLiving === false || yearOf(node.deathDate) !== null;
}

export function buildTreeModel(
  nodes: ApiNode[],
  rels: ApiRelationship[],
  userId: string,
  derivedEdges: DerivedGraphEdge[] = [],
  deletedViewerNodeId: string | null = null,
  connectorNodes: LayoutConnectorNode[] = [],
): TreeModel {
  const layoutNodes = [...nodes, ...connectorNodes];
  const ids = new Set(layoutNodes.map((n) => n.id));
  const parentsOf = new Map<string, string[]>();
  const childrenOf = new Map<string, string[]>();
  const spousesOf = new Map<string, string[]>();
  const siblingPairs: [string, string][] = [];
  const edges: Edge[] = [];

  for (const r of rels) {
    if (!ids.has(r.sourceNodeId) || !ids.has(r.targetNodeId)) continue;
    if (r.type === "PARENT" || r.type === "GUARDIAN") {
      push(parentsOf, r.targetNodeId, r.sourceNodeId);
      push(childrenOf, r.sourceNodeId, r.targetNodeId);
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "blood", line: parentLine(r), label: r.label ?? "Parent" });
    } else if (r.type === "SPOUSE" || r.type === "PARTNER") {
      if (r.status !== "ENDED") {
        push(spousesOf, r.sourceNodeId, r.targetNodeId);
        push(spousesOf, r.targetNodeId, r.sourceNodeId);
      }
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "partner", line: r.status === "ENDED" ? "former" : r.type === "SPOUSE" ? "married" : "partner", label: r.label ?? (r.status === "ENDED" ? "Former partner" : r.type === "SPOUSE" ? "Spouse" : "Partner") });
    } else if (r.type === "SIBLING") {
      siblingPairs.push([r.sourceNodeId, r.targetNodeId]);
    } else if (r.type === "OTHER") {
      // non-hierarchical: drawn as a labelled dotted line, never moves a person's row
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "other", line: "other", label: r.label ?? undefined });
    }
  }

  for (const edge of derivedEdges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    edges.push({
      id: edge.id,
      from: edge.source,
      to: edge.target,
      kind: "other",
      line: "inferred",
      label: edge.label,
    });
  }

  // Only recorded parent links establish parentage. Draw a direct sibling
  // connection when there is no shared branch to show it.
  for (const r of rels) {
    if (r.type !== "SIBLING" || !ids.has(r.sourceNodeId) || !ids.has(r.targetNodeId)) continue;
    const otherParents = parentsOf.get(r.targetNodeId) ?? [];
    if (!parentsOf.get(r.sourceNodeId)?.some(p => otherParents.includes(p))) {
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "sibling", line: "sibling", label: r.label ?? "Sibling" });
    }
  }

  // ---- me
  const linkedMe = nodes.find((n) => n.linkedUserId === userId) ?? null;
  const me =
    linkedMe ??
    (deletedViewerNodeId
      ? connectorNodes.find((n) => n.id === deletedViewerNodeId) ?? null
      : null) ??
    (deletedViewerNodeId
      ? null
      : [...nodes].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ?? null);
  const meId = me?.id ?? null;

  // Count from the viewer in both directions. A deeper branch must not
  // introduce a gap between a parent and child on the opposite side.
  const gen = new Map<string, number>();
  const peers = new Map<string, string[]>();
  for (const edge of edges) {
    if (edge.kind !== "partner") continue;
    push(peers, edge.from, edge.to);
    push(peers, edge.to, edge.from);
  }
  for (const [a, b] of siblingPairs) {
    push(peers, a, b);
    push(peers, b, a);
  }

  // Direct ancestry takes precedence over shortcuts through partners,
  // guardians or siblings. The first visit gives the shortest parent path.
  const ancestors = new Map<string, string[]>();
  for (const link of rels) {
    if (link.type === "PARENT" && ids.has(link.sourceNodeId) && ids.has(link.targetNodeId)) {
      push(ancestors, link.targetNodeId, link.sourceNodeId);
    }
  }
  function placeBranch(root: string) {
    const queue = [root];
    gen.set(root, 0);
    function place(id: string, row: number) {
      if (gen.has(id)) return;
      gen.set(id, row);
      queue.push(id);
    }
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      for (const parent of ancestors.get(id) ?? []) place(parent, gen.get(id)! - 1);
    }
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      const row = gen.get(id)!;
      for (const parent of parentsOf.get(id) ?? []) place(parent, row - 1);
      for (const child of childrenOf.get(id) ?? []) place(child, row + 1);
      for (const peer of peers.get(id) ?? []) place(peer, row);
    }
  }
  if (meId) placeBranch(meId);
  for (const id of ids) if (!gen.has(id)) placeBranch(id);

  // Explicit mother/father links also work for people without a profile gender.
  const roles = new Map<string, string>();
  const kin = new Map<string, string[]>();
  const neighbours = new Map<string, string[]>();
  for (const r of rels) {
    if (!ids.has(r.sourceNodeId) || !ids.has(r.targetNodeId)) continue;
    if (r.type === "PARENT" && (r.label === "Mother" || r.label === "Father")) {
      roles.set(r.sourceNodeId, r.label);
    }
    if (!["PARENT", "GUARDIAN", "SIBLING", "PARTNER", "SPOUSE"].includes(r.type)) continue;
    if (r.type === "PARENT" || r.type === "SIBLING") {
      push(kin, r.sourceNodeId, r.targetNodeId);
      push(kin, r.targetNodeId, r.sourceNodeId);
    }
    push(neighbours, r.sourceNodeId, r.targetNodeId);
    push(neighbours, r.targetNodeId, r.sourceNodeId);
  }
  const gender = new Map(layoutNodes.map(n => [n.id, n.gender?.toUpperCase()]));
  const isWoman = (id: string) => ["FEMALE", "F"].includes(gender.get(id) ?? "") ||
    ((!gender.get(id) || gender.get(id) === "UNKNOWN") && roles.get(id) === "Mother");
  const created = new Map(nodes.map(n => [n.id, n.createdAt]));
  const byAge = (a: string, b: string) =>
    (created.get(a) ?? "").localeCompare(created.get(b) ?? "") || a.localeCompare(b);
  const myParents = rels
    .filter(r => r.type === "PARENT" && r.targetNodeId === meId && ids.has(r.sourceNodeId))
    .sort((a,b) => Number(a.parentKind === "STEP") - Number(b.parentKind === "STEP") ||
      byAge(a.sourceNodeId, b.sourceNodeId));
  const parentFor = (role: "Mother" | "Father") =>
    myParents.find(r => r.label === role)?.sourceNodeId ??
    myParents.find(r => !r.label && (role === "Mother" ? isWoman(r.sourceNodeId)
      : ["MALE", "M"].includes(gender.get(r.sourceNodeId) ?? "") || roles.get(r.sourceNodeId) === "Father"))?.sourceNodeId ?? null;
  const motherId = parentFor("Mother");
  const fatherId = parentFor("Father");
  // Unlabelled parents still need distinct branches. Do not invent roles for filters.
  const remaining = myParents.map(r => r.sourceNodeId).filter(id => id !== motherId && id !== fatherId);
  const leftId = (FATHER_ON_LEFT ? fatherId : motherId) ?? remaining.shift() ?? null;
  const rightId = (FATHER_ON_LEFT ? motherId : fatherId) ?? remaining.shift() ?? null;

  // Walk from each parent independently. Never use the viewer or the other
  // parent as a shortcut between branches. Shared relatives stay central.
  function distances(graph: Map<string, string[]>, root: string | null, opposite: string | null) {
    const result = new Map<string, number>();
    if (!root) return result;
    const queue = [root];
    result.set(root, 0);
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      for (const next of graph.get(current) ?? []) {
        if (next === meId || next === opposite || result.has(next)) continue;
        result.set(next, result.get(current)! + 1);
        queue.push(next);
      }
    }
    return result;
  }
  const left = distances(neighbours, leftId, rightId);
  const right = distances(neighbours, rightId, leftId);
  const leftKin = distances(kin, leftId, rightId);
  const rightKin = distances(kin, rightId, leftId);
  const centre = new Set<string>();
  if (meId) {
    const queue = [meId];
    centre.add(meId);
    for (let i = 0; i < queue.length; i++) {
      const id = queue[i];
      for (const child of childrenOf.get(id) ?? []) {
        if (!centre.has(child)) {
          centre.add(child);
          queue.push(child);
        }
      }
    }
    for (const id of queue) for (const partner of spousesOf.get(id) ?? []) centre.add(partner);
  }
  function sideOf(id: string): -1 | 0 | 1 {
    if (centre.has(id)) return 0;
    // A marriage between branches must not pull a sibling across the tree.
    const a = leftKin.get(id) ?? Infinity;
    const b = rightKin.get(id) ?? Infinity;
    if (a !== b) return a < b ? -1 : 1;
    const l = left.get(id) ?? Infinity;
    const r = right.get(id) ?? Infinity;
    return l === r ? 0 : l < r ? -1 : 1;
  }

  // Give each row its own centre. A wider family on one side must never
  // displace the opposite branch across the viewer's axis.
  const rows = new Map<number, string[]>();
  for (const n of nodes) {
    const row = gen.get(n.id) ?? 0;
    if (!rows.has(row)) rows.set(row, []);
    rows.get(row)!.push(n.id);
  }
  const xOf = new Map<string, number>();
  const partners = new Map<string, string[]>();
  for (const e of edges) {
    if (e.kind !== "partner") continue;
    push(partners, e.from, e.to);
    push(partners, e.to, e.from);
  }
  // Co-parents can share a branch even without a recorded marriage.
  for (const parents of ancestors.values()) {
    if (parents.length !== 2) continue;
    const [a,b] = parents;
    push(partners, a, b);
    push(partners, b, a);
  }

  const viewerRow = meId ? gen.get(meId) ?? 0 : 0;
  // Lay out the viewer first, then work outward so couples can sit above their children.
  const orderedRows = [...rows.keys()].sort((a,b) => Math.abs(a-viewerRow)-Math.abs(b-viewerRow) || a-b);
  for (const g of orderedRows) {
    const row = rows.get(g)!;
    const linked = g < viewerRow ? childrenOf : parentsOf;
    const anchor = (id: string) => {
      const xs = (linked.get(id) ?? []).flatMap(p => xOf.has(p) ? [xOf.get(p)!] : []);
      return xs.length ? xs.reduce((a,b) => a+b,0)/xs.length : undefined;
    };
    const central = row.filter(id => sideOf(id) === 0)
      .sort((a,b) => Number(b === meId) - Number(a === meId) ||
        (anchor(a) ?? 0) - (anchor(b) ?? 0) || byAge(a,b));
    const unplaced = new Set(central);
    const middle: string[] = [];
    let beforeViewer = 0;
    for (const id of central) {
      if (!unplaced.delete(id)) continue;
      const mates = (partners.get(id) ?? []).filter(p => unplaced.delete(p)).sort(byAge);
      if (g === viewerRow && id !== meId && beforeViewer < middle.length - beforeViewer) {
        middle.unshift(id, ...mates);
        beforeViewer += mates.length + 1;
      } else {
        middle.push(id, ...mates);
      }
    }
    const viewerIndex = meId ? middle.indexOf(meId) : -1;
    const origin = viewerIndex >= 0 ? viewerIndex : (middle.length - 1)/2;
    middle.forEach((id,i) => xOf.set(id, (i-origin)*COL_GAP));

    for (const direction of [-1, 1] as const) {
      const root = direction === -1 ? leftId : rightId;
      const branch = row.filter(id => sideOf(id) === direction);
      const available = new Set(branch);
      const priority = (a: string,b: string) =>
        Number(b === root) - Number(a === root) ||
        Number(anchor(a) === undefined) - Number(anchor(b) === undefined) ||
        direction * ((anchor(a) ?? 0) - (anchor(b) ?? 0)) ||
        Number(isWoman(a)) - Number(isWoman(b)) || byAge(a,b);
      branch.sort(priority);
      const inner = direction === -1 ? origin : middle.length - 1 - origin;
      let next = Math.max(1, inner + 1) * COL_GAP;
      for (const id of branch) {
        if (!available.delete(id)) continue;
        const mates = (partners.get(id) ?? []).filter(p => available.has(p))
          .sort((a,b) => Number(spousesOf.get(id)?.includes(b) ?? false) -
            Number(spousesOf.get(id)?.includes(a) ?? false) || priority(a,b));
        for (const mate of mates) available.delete(mate);
        const group = mates.length > 1 ? [mates[0], id, ...mates.slice(1)] : [id, ...mates];
        const target = anchor(id);
        if (target !== undefined) next = Math.max(next, direction*target - (group.length-1)*COL_GAP/2);
        for (const member of group) {
          xOf.set(member, direction*next);
          next += COL_GAP;
        }
        if (mates.length) next += COL_GAP * 0.25;
      }
    }
    // Keep both direct parents equally far from the viewer even when one
    // parent has several partners. Move the entire side to keep its spacing.
    if (leftId && rightId && row.includes(leftId) && row.includes(rightId)) {
      const leftX = xOf.get(leftId)!;
      const rightX = xOf.get(rightId)!;
      const radius = Math.max(-leftX, rightX);
      for (const id of row) {
        const side = sideOf(id);
        if (side) xOf.set(id, xOf.get(id)! + (side < 0 ? -radius - leftX : radius - rightX));
      }
    }
  }

  const minGen = Math.min(...[...gen.values()], 0);
  const people: Person[] = nodes.map((n) => {
    const g = (gen.get(n.id) ?? 0) - minGen;
    const b = yearOf(n.birthDate);
    const d = yearOf(n.deathDate);
    const deceased = isPersonDeceased(n);
    return {
      id: n.id,
      name: n.displayName?.trim() || [n.firstName, n.lastName].filter((name): name is string => !!name?.trim()).join(" "),
      years: d ? `${b ?? "?"} – ${d}` : b ? (deceased ? `${b}` : `b. ${b}`) : "",
      gender: n.gender,
      avatarUrl: n.avatarUrl,
      deceased,
      isMe: n.id === me?.id,
      gen: g,
      side: sideOf(n.id),
      x: xOf.get(n.id) ?? 0,
      y: g * ROW_GAP,
    };
  });

  const meGen = me ? (gen.get(me.id) ?? minGen) - minGen : 0;
  return {
    people,
    edges,
    meId,
    meGen,
    hasVisibleMe: people.some((person) => person.isMe),
    parentsOf,
    childrenOf,
    spousesOf,
    siblingPairs,
    fatherId,
    motherId,
  };
}

export function generationLabel(delta: number, hasVisibleMe = true) {
  if (delta === 0) return hasVisibleMe ? "YOU" : "";
  if (delta === -1) return "PARENTS";
  if (delta < 0) return `${"GREAT-".repeat(-delta - 2)}GRANDPARENTS`;
  if (delta === 1) return "CHILDREN";
  return `${"GREAT-".repeat(delta - 2)}GRANDCHILDREN`;
}

function ancestors(model: TreeModel, id: string, acc = new Set<string>()) {
  for (const p of model.parentsOf.get(id) ?? []) {
    if (!acc.has(p)) {
      acc.add(p);
      ancestors(model, p, acc);
    }
  }
  return acc;
}

function descendants(model: TreeModel, id: string, acc = new Set<string>()) {
  for (const c of model.childrenOf.get(id) ?? []) {
    if (!acc.has(c)) {
      acc.add(c);
      descendants(model, c, acc);
    }
  }
  return acc;
}

/** null = show everyone */
export function visibleIds(model: TreeModel, filter: TreeFilter): Set<string> | null {
  const me = model.meId;
  if (filter === "everyone" || !me) return null;
  const withSpouses = (s: Set<string>) => {
    for (const id of [...s]) (model.spousesOf.get(id) ?? []).forEach((x) => s.add(x));
    return s;
  };

  switch (filter) {
    case "mine":
      return withSpouses(new Set([me, ...ancestors(model, me), ...descendants(model, me)]));
    case "descendants":
      return withSpouses(new Set([me, ...descendants(model, me)]));
    case "mother":
    case "father": {
      const parent = filter === "mother" ? model.motherId : model.fatherId;
      const otherParent = filter === "mother" ? model.fatherId : model.motherId;
      if (!parent) return new Set([me]);

      const out = new Set<string>([me, parent]);

      const familyAncestors = new Set<string>([
        parent,
        ...ancestors(model, parent),
      ]);

      for (const id of familyAncestors) {
        out.add(id);

        for (const child of descendants(model, id)) {
          out.add(child);
        }
      }

      let changed = true;
      while (changed) {
        changed = false;

        for (const [a, b] of model.siblingPairs) {
          // A direct sibling link from you may belong to the other parent's branch.
          if (a === me || b === me) continue;
          const sibling =
            out.has(a) && !out.has(b) ? b : out.has(b) && !out.has(a) ? a : null;
          if (sibling) {
            out.add(sibling);
            for (const child of descendants(model, sibling)) {
              out.add(child);
            }
            changed = true;
          }
        }
      }

      const visible = withSpouses(out);
      if (otherParent) visible.delete(otherParent);
      return visible;
    }
    case "partner": {
      const out = new Set([me]);
      for (const s of model.spousesOf.get(me) ?? []) {
        out.add(s);
        ancestors(model, s).forEach((a) => out.add(a));
      }
      return out;
    }
  }
}