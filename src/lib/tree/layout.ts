import type { ApiNode, ApiRelationship, TreeFilter } from "./types";

export const NODE_R = 35;
export const ROW_GAP = 190;
export const COL_GAP = 150;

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
  parentsOf: Map<string, string[]>;
  childrenOf: Map<string, string[]>;
  spousesOf: Map<string, string[]>;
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
): TreeModel {
  const ids = new Set(nodes.map((n) => n.id));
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
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "blood" });
    } else if (r.type === "SPOUSE" || r.type === "PARTNER") {
      push(spousesOf, r.sourceNodeId, r.targetNodeId);
      push(spousesOf, r.targetNodeId, r.sourceNodeId);
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "partner" });
    } else if (r.type === "SIBLING") {
      siblingPairs.push([r.sourceNodeId, r.targetNodeId]);
    } else if (r.type === "OTHER") {
      // non-hierarchical: drawn as a labelled dotted line, never moves a person's row
      edges.push({ id: r.id, from: r.sourceNodeId, to: r.targetNodeId, kind: "other", label: r.label ?? undefined });
    }
  }

  // Siblings only get their own line when they don't already share a parent.
  for (const [a, b] of siblingPairs) {
    const pa = parentsOf.get(a) ?? [];
    const pb = parentsOf.get(b) ?? [];
    if (!pa.some((p) => pb.includes(p))) {
      edges.push({ id: `sib-${a}-${b}`, from: a, to: b, kind: "sibling" });
    }
  }

  // ---- generations: a child sits below its parents; couples/siblings share a row
  const gen = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  const sameRow: [string, string][] = [
    ...edges.filter((e) => e.kind !== "blood" && e.kind !== "other").map((e) => [e.from, e.to] as [string, string]),
    ...siblingPairs,
  ];
  for (let i = 0; i < 60; i++) {
    let changed = false;
    for (const [child, parents] of parentsOf) {
      const g = Math.max(...parents.map((p) => gen.get(p) ?? 0)) + 1;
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
  const me =
    nodes.find((n) => n.linkedUserId === userId) ??
    [...nodes].sort((a, b) => a.createdAt.localeCompare(b.createdAt))[0] ??
    null;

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
      }
      units.push(unit);
    }

    const desired = (unit: string[]) => {
      const xs = unit
        .flatMap((id) => parentsOf.get(id) ?? [])
        .map((p) => xOf.get(p))
        .filter((v): v is number => v !== undefined);
      return xs.length ? xs.reduce((s, v) => s + v, 0) / xs.length : null;
    };

    const withDesired = units.map((u, i) => ({ u, d: desired(u), i }));
    withDesired.sort((a, b) => {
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
      name: n.displayName?.trim() || `${n.firstName} ${n.lastName}`.trim(),
      years: d ? `${b ?? "?"} – ${d}` : b ? (deceased ? `${b}` : `b. ${b}`) : "",
      gender: n.gender,
      avatarUrl: n.avatarUrl,
      deceased,
      isMe: n.id === me?.id,
      gen: g,
      x: (xOf.get(n.id) ?? 0) - shift,
      y: g * ROW_GAP,
    };
  });

  const meGen = people.find((p) => p.isMe)?.gen ?? 0;
  return { people, edges, meId: me?.id ?? null, meGen, parentsOf, childrenOf, spousesOf };
}

export function generationLabel(delta: number) {
  if (delta === 0) return "YOU";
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
  const genderOf = (id: string) => model.people.find((p) => p.id === id)?.gender;

  switch (filter) {
    case "mine":
      return withSpouses(new Set([me, ...ancestors(model, me), ...descendants(model, me)]));
    case "descendants":
      return withSpouses(new Set([me, ...descendants(model, me)]));
    case "mother":
    case "father": {
      const want = filter === "mother" ? "FEMALE" : "MALE";
      const parent = (model.parentsOf.get(me) ?? []).find((p) => genderOf(p) === want);
      return parent ? new Set([me, parent, ...ancestors(model, parent)]) : new Set([me]);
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
