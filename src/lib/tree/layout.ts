import type { ApiNode, ApiRelationship, TreeFilter } from "./types";

export const NODE_R = 35;
export const ROW_GAP = 190;
export const COL_GAP = 150;
/** true: father's family on the left, mother's on the right. false: the other way round. */
export const FATHER_ON_LEFT = false;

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
  /** -1 = father's side, 0 = centre (you, your siblings, your line), 1 = mother's side */
  side: -1 | 0 | 1;
  x: number;
  y: number;
};

export type Edge = {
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
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "blood", label: "Parent" });
    } else if (r.type === "SPOUSE" || r.type === "PARTNER") {
      push(spousesOf, r.sourceNodeId, r.targetNodeId);
      push(spousesOf, r.targetNodeId, r.sourceNodeId);
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "partner", label: r.type === "SPOUSE" ? "Spouse" : "Partner" });
    } else if (r.type === "SIBLING") {
      siblingPairs.push([r.sourceNodeId, r.targetNodeId]);
    } else if (r.type === "OTHER") {
      // non-hierarchical: drawn as a labelled dotted line, never moves a person's row
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "other", label: r.label ?? undefined });
    }
  }

  for (const edge of derivedEdges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) continue;
    edges.push({
      id: edge.id,
      from: edge.source,
      to: edge.target,
      kind: "other",
      label: edge.label,
    });
  }

  // A partner/spouse inherits the parent's derived child lines. This is
  // visual and never persisted as an extra PARENT relationship.
  const partnerParentPairs = new Set<string>();
  /** children of a couple count as children of both partners (for sides, siblings, centring) */
  const inherited: [string, string][] = [];
  for (const [parentId, childIds] of childrenOf) {
    for (const partnerId of spousesOf.get(parentId) ?? []) {
      for (const childId of childIds) {
        const pairKey = `${partnerId}:${childId}`;
        const alreadyDirect = edges.some(
          (edge) => edge.kind === "blood" && edge.from === partnerId && edge.to === childId,
        );
        if (!partnerParentPairs.has(pairKey) && !alreadyDirect) {
          partnerParentPairs.add(pairKey);
          inherited.push([partnerId, childId]);
          edges.push({
            id: `partner-parent-${partnerId}-${childId}`,
            from: partnerId,
            to: childId,
            kind: "blood",
            label: "Parent",
          });
        }
      }
    }
  }

  for (const [partnerId, childId] of inherited) {
    push(parentsOf, childId, partnerId);
    push(childrenOf, partnerId, childId);
  }

  // Siblings inherit each other's known parents. This infers shared-parent
  // layout edges without storing extra PARENT rows in the database.
  let siblingParentsChanged = true;
  for (let pass = 0; pass < 60 && siblingParentsChanged; pass++) {
    siblingParentsChanged = false;
    for (const [a, b] of siblingPairs) {
      const sharedParents = new Set([...(parentsOf.get(a) ?? []), ...(parentsOf.get(b) ?? [])]);
      for (const parentId of sharedParents) {
        for (const siblingId of [a, b]) {
          const current = parentsOf.get(siblingId) ?? [];
          if (!current.includes(parentId)) {
            push(parentsOf, siblingId, parentId);
            push(childrenOf, parentId, siblingId);
            siblingParentsChanged = true;
          }
        }
      }
    }
  }

  for (const [parentId, childIds] of childrenOf) {
    for (const childId of childIds) {
      const alreadyDirect = edges.some(
        (edge) => edge.kind === "blood" && edge.from === parentId && edge.to === childId,
      );
      if (!alreadyDirect) {
        edges.push({
          id: `derived-parent-${parentId}-${childId}`,
          from: parentId,
          to: childId,
          kind: "blood",
          label: "Parent",
        });
      }
    }
  }

  // ---- generations: a child sits below its parents; couples/siblings share a row
  const gen = new Map<string, number>(layoutNodes.map((n) => [n.id, 0]));
  const sameRow: [string, string][] = [
    ...edges.filter((e) => e.kind !== "blood" && e.kind !== "other").map((e) => [e.from, e.to] as [string, string]),
    ...siblingPairs,
  ];
  for (let i = 0; i < 60; i++) {
    let changed = false;
    for (const [child, parents] of parentsOf) {
      const parentGen = Math.max(...parents.map((p) => gen.get(p) ?? 0));
      for (const parent of parents) {
        if (parentGen > (gen.get(parent) ?? 0)) {
          gen.set(parent, parentGen);
          changed = true;
        }
      }
      const g = parentGen + 1;
      if (g > (gen.get(child) ?? 0)) {
        gen.set(child, g);
        changed = true;
      }
    }
    for (const [a, b] of sameRow) {
      const m = Math.max(gen.get(a) ?? 0, gen.get(b) ?? 0);
      if (gen.get(a) !== m || gen.get(b) !== m) {
        gen.set(a, m);
        gen.set(b, m);
        changed = true;
      }
    }
    if (!changed) break;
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

  // ---- sides: father's family left, mother's family right
  const genderById = new Map(layoutNodes.map((n) => [n.id, n.gender]));
  const side = new Map<string, -1 | 0 | 1>();
  let fatherId: string | null = null;
  let motherId: string | null = null;
  if (me) {
    const ps = parentsOf.get(me.id) ?? [];
    const g = (id: string) => (genderById.get(id) ?? "").toString().trim().toUpperCase();
    fatherId = ps.find((p) => g(p) === "MALE" || g(p) === "M") ?? null;
    motherId = ps.find((p) => g(p) === "FEMALE" || g(p) === "F") ?? null;
    const rest = ps.filter((p) => p !== fatherId && p !== motherId);
    if (!fatherId) fatherId = rest.shift() ?? null;
    if (!motherId) motherId = rest.shift() ?? null;
    // only one parent linked to you? the other one is that parent's spouse
    const firstSpouse = (id: string | null) =>
      id ? ((spousesOf.get(id) ?? []).find((s) => s !== me.id) ?? null) : null;
    if (fatherId && !motherId) motherId = firstSpouse(fatherId);
    if (motherId && !fatherId) fatherId = firstSpouse(motherId);
  }
  const leftId = FATHER_ON_LEFT ? fatherId : motherId;
  const rightId = FATHER_ON_LEFT ? motherId : fatherId;

  const walk = (start: string[], map: Map<string, string[]>) => {
    const out = new Set<string>();
    const st = [...start];
    while (st.length) {
      const id = st.pop()!;
      for (const n of map.get(id) ?? []) {
        if (!out.has(n)) {
          out.add(n);
          st.push(n);
        }
      }
    }
    return out;
  };
  // a parent, their ancestors, and everyone descending from those ancestors (aunts, uncles, cousins)
  const branch = (parent: string | null) => {
    if (!parent) return new Set<string>();
    const roots = new Set([parent, ...walk([parent], parentsOf)]);
    return new Set([...roots, ...walk([...roots], childrenOf)]);
  };
  const assign = (set: Set<string>, s: -1 | 1) =>
    set.forEach((id) => {
      if (!side.has(id)) side.set(id, s);
    });
  assign(branch(leftId), -1);
  assign(branch(rightId), 1);
  // spouses join their partner's side
  for (const [id, s] of [...side]) {
    for (const sp of spousesOf.get(id) ?? []) if (!side.has(sp)) side.set(sp, s);
  }
  // you, your siblings, your children and their spouses are the centre
  if (me) {
    const parentIds = [fatherId, motherId].filter((x): x is string => !!x);
    const centre = new Set([me.id, ...walk([me.id], childrenOf), ...walk(parentIds, childrenOf)]);
    for (const id of [...centre]) (spousesOf.get(id) ?? []).forEach((sp) => centre.add(sp));
    centre.forEach((id) => side.set(id, 0));
  }
  const sideOf = (id: string): -1 | 0 | 1 => side.get(id) ?? 0;

  // siblings = explicit SIBLING links plus anyone on the same row who shares a parent
  const order = new Map(nodes.map((n, i) => [n.id, i] as const));
  const sibs = new Map<string, Set<string>>();
  const linkSib = (a: string, b: string) => {
    if (a === b) return;
    (sibs.get(a) ?? sibs.set(a, new Set()).get(a)!).add(b);
    (sibs.get(b) ?? sibs.set(b, new Set()).get(b)!).add(a);
  };
  for (const [a, b] of siblingPairs) linkSib(a, b);
  for (const kids of childrenOf.values()) {
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        if ((gen.get(kids[i]) ?? 0) === (gen.get(kids[j]) ?? 0)) linkSib(kids[i], kids[j]);
      }
    }
  }
  const siblingPartners = new Map<string, string[]>(
    [...sibs].map(([k, v]) => [k, [...v]] as [string, string[]]),
  );

  /** siblings on the outside, spouse right next to their partner, Father/Mother innermost */
  const arrange = (idsIn: string[], inner: string | null, innerLast: boolean) => {
    const inSet = new Set(idsIn);
    const isBlood = (id: string) => siblingPartners.has(id) || id === inner;
    const placed = new Set<string>();
    const out: string[] = [];
    const add = (id: string) => {
      if (placed.has(id) || id === inner) return;
      placed.add(id);
      out.push(id);
      for (const sp of spousesOf.get(id) ?? []) if (inSet.has(sp) && !isBlood(sp)) add(sp);
    };
    idsIn.filter((id) => isBlood(id) && id !== inner).forEach(add);
    idsIn.forEach(add);
    return inner && inSet.has(inner) ? (innerLast ? [...out, inner] : [inner, ...out]) : out;
  };
  // left cluster: [newest sibling ... oldest sibling, left parent]
  // right cluster: [right parent, oldest sibling ... newest sibling]
  // so the two parents are always side by side and new siblings are added on the outside
  const arrangeUnit = (unit: string[]) => {
    const sorted = [...unit].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
    return [
      ...arrange(sorted.filter((i) => sideOf(i) === -1).reverse(), leftId, true),
      ...arrange(sorted.filter((i) => sideOf(i) === 0), null, true),
      ...arrange(sorted.filter((i) => sideOf(i) === 1), rightId, false),
    ];
  };

  // ---- x ordering, row by row
  const rows = new Map<number, ApiNode[]>();
  for (const n of nodes) {
    const g = gen.get(n.id) ?? 0;
    (rows.get(g) ?? rows.set(g, []).get(g)!).push(n);
  }
  const xOf = new Map<string, number>();

  for (const g of [...rows.keys()].sort((a, b) => a - b)) {
    const row = rows.get(g)!;

    // units = couples kept side by side
    const seen = new Set<string>();
    const units: string[][] = [];
    for (const n of row) {
      if (seen.has(n.id)) continue;
      const unit: string[] = [];
      const stack = [n.id];
      while (stack.length) {
        const id = stack.pop()!;
        if (seen.has(id) || (gen.get(id) ?? 0) !== g) continue;
        seen.add(id);
        unit.push(id);
        (spousesOf.get(id) ?? []).forEach((s) => stack.push(s));
        (siblingPartners.get(id) ?? []).forEach((s) => stack.push(s));
      }
      units.push(arrangeUnit(unit));
    }

    const desired = (unit: string[]) => {
      const parentIds = new Set(
        unit.flatMap((id) =>
          (parentsOf.get(id) ?? []).flatMap((p) => [p, ...(spousesOf.get(p) ?? [])]),
        ),
      );
      const xs = [...parentIds]
        .map((p) => xOf.get(p))
        .filter((v): v is number => v !== undefined);
      return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
    };

    const unitSide = (u: string[]) => u.reduce((s, id) => s + sideOf(id), 0) / u.length;
    const innerRank = (u: string[]) =>
      (rightId && u.includes(rightId) ? 1 : 0) - (leftId && u.includes(leftId) ? 1 : 0);

    const withDesired = units.map((u, i) => ({ u, d: desired(u), i, s: unitSide(u), r: innerRank(u) }));
    withDesired.sort((a, b) => {
      if (a.s !== b.s) return a.s - b.s;
      if (a.r !== b.r) return a.r - b.r;
      if (a.d === null && b.d === null) return a.i - b.i;
      if (a.d === null) return 1;
      if (b.d === null) return -1;
      return a.d - b.d || a.i - b.i;
    });

    let cursor = -Infinity;
    for (const { u, d } of withDesired) {
      const width = (u.length - 1) * COL_GAP;
      let start: number;
      if (cursor === -Infinity) start = d !== null ? d - width / 2 : 0;
      else start = Math.max(d !== null ? d - width / 2 : cursor + COL_GAP, cursor + COL_GAP);
      u.forEach((id, k) => xOf.set(id, start + k * COL_GAP));
      cursor = start + width;
    }
  }

  // centre the whole thing on x = 0
  const xs = [...xOf.values()];
  const shift = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 0;

  const minGen = Math.min(...[...gen.values()], 0);
  const people: Person[] = nodes.map((n) => {
    const g = (gen.get(n.id) ?? 0) - minGen;
    const b = yearOf(n.birthDate);
    const d = yearOf(n.deathDate);
    const deceased = n.isLiving === false || d !== null;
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
      x: (xOf.get(n.id) ?? 0) - shift,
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