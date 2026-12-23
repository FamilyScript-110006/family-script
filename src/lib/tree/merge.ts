import type { ApiNode, ApiRelationship } from "./types";

export type TreeLink = {
  invitedTreeId: string;
  localId: string;
  remoteId: string;
  kind: string;
  name: string;
};
export type Branch = {
  link: TreeLink;
  nodes: ApiNode[];
  rels: ApiRelationship[];
};
export type NameMatchCandidate = {
  key: string;
  localName: string;
  incomingName: string;
  treeName: string;
};

function fullName(n: ApiNode) {
  const name = [n.firstName, n.lastName].filter(Boolean).join(" ").trim();
  return (name.includes(" ") ? name : n.displayName || name)
    .normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
}

function displayName(n: ApiNode) {
  return n.displayName?.trim() || [n.firstName, n.lastName].filter(Boolean).join(" ").trim() || "Unnamed person";
}

function groupBy(nodes: ApiNode[], key: (n: ApiNode) => string | null) {
  const groups = new Map<string, ApiNode[]>();
  for (const node of nodes) {
    const value = key(node);
    if (!value) continue;
    const group = groups.get(value) ?? [];
    group.push(node);
    groups.set(value, group);
  }
  return groups;
}

function edgeKey(r: ApiRelationship) {
  const pair = [r.sourceNodeId, r.targetNodeId].sort();
  return JSON.stringify([r.type, ...pair]);
}

const profileFields = [
  "firstName",
  "lastName",
  "displayName",
  "gender",
  "birthDate",
  "deathDate",
  "isLiving",
  "avatarUrl",
  "middleName",
  "maidenName",
  "nickname",
  "birthPlace",
  "deathPlace",
  "bio",
  "occupation",
  "bloodGroup",
] as const satisfies readonly (keyof ApiNode)[];

function hasValue(value: unknown) {
  return value !== null && value !== undefined && value !== "";
}

function mergeMissingProfileFields(local: ApiNode, incoming: ApiNode): ApiNode {
  const merged = { ...local };
  for (const field of profileFields) {
    if (!hasValue(local[field]) && hasValue(incoming[field])) {
      Object.assign(merged, { [field]: incoming[field] });
    }
  }
  return merged;
}

function matchPeople(
  nodes: ApiNode[],
  rels: ApiRelationship[],
  branch: Branch,
  decisions: Record<string, boolean>,
  nameMatches: NameMatchCandidate[],
) {
  const {localId, remoteId, kind} = branch.link;
  const matches = new Map<string,string>();
  if (kind === "SAME") matches.set(remoteId, localId);
  const taken = new Set(matches.values());
  const pendingKeys = new Set(nameMatches.map((candidate) => candidate.key));

  function matchBy(
    key: (n:ApiNode) => string | null,
    check: (a:ApiNode, b:ApiNode) => boolean,
    confirmByName = false,
  ) {
    const existing = groupBy(nodes,key);
    const incoming = groupBy(branch.nodes,key);
    let changed;
    do {
      changed = false;
      for (const [value, people] of incoming) {
        const candidates = existing.get(value);
        if (people.length !== 1 || candidates?.length !== 1) continue;
        const [a] = candidates, [b] = people;
        if (matches.has(b.id) || taken.has(a.id)) continue;
        if (kind !== "SAME" && b.id === remoteId && a.id === localId) continue;
        if (!check(a,b)) continue;
        if (confirmByName) {
          const matchKey = JSON.stringify([branch.link.invitedTreeId, b.id, a.id]);
          const decision = decisions[matchKey];
          if (decision !== true) {
            if (decision === undefined && !pendingKeys.has(matchKey)) {
              nameMatches.push({
                key: matchKey,
                localName: displayName(a),
                incomingName: displayName(b),
                treeName: branch.link.name,
              });
              pendingKeys.add(matchKey);
            }
            continue;
          }
        }
        matches.set(b.id,a.id);
        taken.add(a.id);
        changed = true;
      }
    } while (changed);
  }
  matchBy(n=>n.linkedUserId,()=>true);
  matchBy(
    fullName,
    (a,b) => fullName(a).includes(" ") && !(a.linkedUserId && b.linkedUserId),
    true,
  );
  return matches;
}

export function mergeBranches(
  local: ApiNode[],
  relationships: ApiRelationship[],
  branches: Branch[],
  nameMatchDecisions: Record<string, boolean> = {},
) {
  const nodes = [...local];
  const rels = [...relationships];
  const origins = new Map<string, Branch>();
  const nameMatches: NameMatchCandidate[] = [];
  const seen = new Set(relationships.map(edgeKey));
  function addRelationship(r:ApiRelationship){
    const key=edgeKey(r);
    if (r.sourceNodeId===r.targetNodeId || seen.has(key)) return;
    seen.add(key);
    rels.push(r);
  }
  for (const branch of branches) {
    const { localId, remoteId, kind, invitedTreeId } = branch.link;
    if (
      !local.some((n) => n.id === localId) ||
      !branch.nodes.some((n) => n.id === remoteId)
    )
      continue;
    const same = kind === "SAME";
    const matches=matchPeople(nodes,rels,branch,nameMatchDecisions,nameMatches);
    const resolve = (id: string) => matches.get(id) ?? id;
    const indices=new Map(nodes.map((node,index)=>[node.id,index]));
    for (const node of branch.nodes) {
      const index=indices.get(resolve(node.id));
      if (index!==undefined) {
        nodes[index]=mergeMissingProfileFields(nodes[index], node);
        continue;
      }
      nodes.push(node);
      origins.set(node.id, branch);
    }
    for (const r of branch.rels) {
      addRelationship({
        ...r,
        sourceNodeId: resolve(r.sourceNodeId),
        targetNodeId: resolve(r.targetNodeId),
      });
    }
    if (!same)
      addRelationship({
        id: "connection-" + invitedTreeId,
        sourceNodeId: kind === "PARENT" ? resolve(remoteId) : localId,
        targetNodeId: kind === "PARENT" ? localId : resolve(remoteId),
        type: kind === "CHILD" ? "PARENT" : kind,
        status: "ACTIVE",
      });
  }
  return { nodes, rels, origins, nameMatches };
}
