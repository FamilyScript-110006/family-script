import { inferPrecision, type DatePrecision } from "./profile-utils";

/**
 * Shared timeline event shape and derivation, used by the per-person
 * timeline (`.../nodes/[nodeId]/timeline`) and the family-wide timeline
 * (`.../trees/[treeId]/timeline`).
 *
 * Derived events (birth, death, marriage, partnership) are computed on the
 * fly from the profile and relationship fields they come from. They are never
 * stored, so correcting the source field corrects the event.
 *
 * Only types are imported from Prisma-free modules here, so this file stays
 * safe to import from client code later.
 */

export type TimelineCategory =
  | "BIRTH"
  | "MARRIAGE"
  | "MIGRATION"
  | "EDUCATION"
  | "CAREER"
  | "LOSS"
  | "MILESTONE"
  | "OTHER";

export type TimelineSource = "CUSTOM" | "BIRTH" | "DEATH" | "MARRIAGE" | "PARTNERSHIP";

export interface TimelineParticipantDto {
  deceased?: boolean;
  id: string;
  name: string;
  avatarUrl: string | null;
}

/** Media rows are passed through as stored. */
export type TimelineMediaDto = {
  id: string;
  fileUrl: string;
  caption: string | null;
  [key: string]: unknown;
};

export interface TimelineEventDto {
  id: string;
  source: TimelineSource;
  category: TimelineCategory;
  title: string;
  description: string | null;
  /** ISO string. */
  eventDate: string;
  datePrecision: DatePrecision;
  location: string | null;
  destination: string | null;
  isDerived: boolean;
  /** The profile a derived birth/death/marriage-fallback event is read from. */
  sourceNodeId: string | null;
  /** The relationship a derived marriage/partnership event is read from. */
  sourceRelationshipId: string | null;
  participants: TimelineParticipantDto[];
  media: TimelineMediaDto[];
  storyId: string | null;
}

export interface TimelineResponse {
  events: TimelineEventDto[];
  viewer: { canEdit: boolean };
}

/** What derivation needs to know about a person. */
export interface DerivationNode {
  id: string;
  firstName: string;
  lastName: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  birthDate?: Date | null;
  birthPlace?: string | null;
  deathDate?: Date | null;
  deathPlace?: string | null;
  /** From the family profile; used only when no dated spouse relationship exists. */
  marriageDate?: Date | null;
}

export interface DerivationRelationship {
  id: string;
  type: string;
  status: string;
  startDate: Date | null;
  sourceNodeId: string;
  targetNodeId: string;
}

/** A custom event row as loaded by Prisma, with its participants and media. */
export interface CustomEventRow {
  id: string;
  category: TimelineCategory;
  title: string;
  description: string | null;
  eventDate: Date | null;
  datePrecision: DatePrecision;
  location: string | null;
  destination: string | null;
  storyId: string | null;
  participants: Array<{
    node: {
      id: string;
      firstName: string;
      lastName: string | null;
      displayName: string | null;
      avatarUrl: string | null;
    };
  }>;
  media: TimelineMediaDto[];
}

export function nodeDisplayName(node: {
  displayName: string | null;
  firstName: string;
  lastName: string | null;
}): string {
  return node.displayName || [node.firstName, node.lastName].filter(Boolean).join(" ");
}

function toParticipant(node: DerivationNode): TimelineParticipantDto {
  return { id: node.id, name: nodeDisplayName(node), avatarUrl: node.avatarUrl ?? null };
}

/**
 * Derives birth, death, marriage and partnership events.
 *
 * - Without `focusNodeId` (family-wide): every person's birth and death, one
 *   event per ACTIVE dated SPOUSE/PARTNER relationship, and one "married"
 *   fallback per marriage that has a family-profile `marriageDate` but no dated
 *   spouse relationship. A couple that both carry the same fallback date gets a
 *   single event. Titles name the person ("Rakesh is born in Lahore").
 * - With `focusNodeId` (one person's timeline): only events about that person,
 *   with first-person titles ("Born in Lahore") and that person listed first.
 */
export function deriveTimelineEvents(input: {
  nodes: DerivationNode[];
  relationships: DerivationRelationship[];
  focusNodeId?: string;
}): TimelineEventDto[] {
  const { nodes, relationships, focusNodeId } = input;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const focus = focusNodeId ? byId.get(focusNodeId) ?? null : null;
  if (focusNodeId && !focus) return [];

  const subjects = focus ? [focus] : nodes;
  const named = !focus;
  const events: TimelineEventDto[] = [];

  for (const node of subjects) {
    const name = nodeDisplayName(node);

    if (node.birthDate) {
      events.push({
        id: `derived-birth-${node.id}`,
        source: "BIRTH",
        category: "BIRTH",
        title: named
          ? node.birthPlace ? `${name} is born in ${node.birthPlace}` : `${name} is born`
          : node.birthPlace ? `Born in ${node.birthPlace}` : "Born",
        description: null,
        eventDate: node.birthDate.toISOString(),
        datePrecision: inferPrecision(node.birthDate),
        location: node.birthPlace ?? null,
        destination: null,
        isDerived: true,
        sourceNodeId: node.id,
        sourceRelationshipId: null,
        participants: [toParticipant(node)],
        media: [],
        storyId: null,
      });
    }

    if (node.deathDate) {
      events.push({
        id: `derived-death-${node.id}`,
        source: "DEATH",
        category: "LOSS",
        title: named
          ? node.deathPlace ? `${name} passes away in ${node.deathPlace}` : `${name} passes away`
          : node.deathPlace ? `Passed away in ${node.deathPlace}` : "Passed away",
        description: null,
        eventDate: node.deathDate.toISOString(),
        datePrecision: inferPrecision(node.deathDate),
        location: node.deathPlace ?? null,
        destination: null,
        isDerived: true,
        sourceNodeId: node.id,
        sourceRelationshipId: null,
        participants: [toParticipant(node)],
        media: [],
        storyId: null,
      });
    }
  }

  // Only ACTIVE spouse/partner relationships between people we know about.
  const active = relationships.filter(
    (rel) =>
      rel.status === "ACTIVE" &&
      (rel.type === "SPOUSE" || rel.type === "PARTNER") &&
      byId.has(rel.sourceNodeId) &&
      byId.has(rel.targetNodeId) &&
      (!focus || rel.sourceNodeId === focus.id || rel.targetNodeId === focus.id),
  );

  // People with an ACTIVE, dated SPOUSE relationship: their marriageDate is not needed.
  const hasDatedSpouse = new Set<string>();
  // People linked by an ACTIVE SPOUSE relationship that has no date (family-wide pairing only).
  const undatedSpouses = new Map<string, string[]>();

  for (const rel of active) {
    const source = byId.get(rel.sourceNodeId)!;
    const target = byId.get(rel.targetNodeId)!;
    const isSpouse = rel.type === "SPOUSE";

    if (!rel.startDate) {
      if (isSpouse) {
        undatedSpouses.set(source.id, [...(undatedSpouses.get(source.id) ?? []), target.id]);
        undatedSpouses.set(target.id, [...(undatedSpouses.get(target.id) ?? []), source.id]);
      }
      continue;
    }

    if (isSpouse) {
      hasDatedSpouse.add(source.id);
      hasDatedSpouse.add(target.id);
    }

    const first = focus ?? source;
    const second = focus ? (source.id === focus.id ? target : source) : target;
    const firstName = nodeDisplayName(first);
    const secondName = nodeDisplayName(second);

    events.push({
      id: `derived-rel-${rel.id}`,
      source: isSpouse ? "MARRIAGE" : "PARTNERSHIP",
      category: isSpouse ? "MARRIAGE" : "MILESTONE",
      title: named
        ? isSpouse ? `${firstName} marries ${secondName}` : `${firstName} partners with ${secondName}`
        : isSpouse ? `Married ${secondName}` : `Partnered with ${secondName}`,
      description: null,
      eventDate: rel.startDate.toISOString(),
      datePrecision: inferPrecision(rel.startDate),
      location: null,
      destination: null,
      isDerived: true,
      sourceNodeId: null,
      sourceRelationshipId: rel.id,
      participants: [toParticipant(first), toParticipant(second)],
      media: [],
      storyId: null,
    });
  }

  // Fallback: a marriage date on the family profile, when no dated spouse relationship covers it.
  const consumed = new Set<string>();
  for (const node of subjects) {
    const date = node.marriageDate;
    if (!date || hasDatedSpouse.has(node.id) || consumed.has(node.id)) continue;

    let participants = [toParticipant(node)];
    let title = named ? `${nodeDisplayName(node)} gets married` : "Married";
    let ownerId = node.id;

    if (named) {
      // Family-wide: attach the spouse when it is unambiguous, and fold in the
      // spouse's own fallback when it records the same date, so a couple is one event.
      const partners = [...new Set(undatedSpouses.get(node.id) ?? [])];
      const partner = partners.length === 1 ? byId.get(partners[0]) : undefined;
      if (partner) {
        participants = [toParticipant(node), toParticipant(partner)];
        title = `${nodeDisplayName(node)} marries ${nodeDisplayName(partner)}`;
        if (
          partner.marriageDate &&
          partner.marriageDate.getTime() === date.getTime() &&
          !hasDatedSpouse.has(partner.id)
        ) {
          consumed.add(partner.id);
          ownerId = [node.id, partner.id].sort()[0];
        }
      }
    }

    events.push({
      id: `derived-marriage-${ownerId}`,
      source: "MARRIAGE",
      category: "MARRIAGE",
      title,
      description: null,
      eventDate: date.toISOString(),
      datePrecision: inferPrecision(date),
      location: null,
      destination: null,
      isDerived: true,
      sourceNodeId: ownerId,
      sourceRelationshipId: null,
      participants,
      media: [],
      storyId: null,
    });
  }

  return events;
}

/** Custom events are stored; this only reshapes them. Undated rows cannot be placed and are skipped. */
export function serializeCustomEvent(event: CustomEventRow): TimelineEventDto | null {
  if (!event.eventDate) return null;
  return {
    id: event.id,
    source: "CUSTOM",
    category: event.category,
    title: event.title,
    description: event.description,
    eventDate: event.eventDate.toISOString(),
    datePrecision: event.datePrecision,
    location: event.location,
    destination: event.destination,
    isDerived: false,
    sourceNodeId: null,
    sourceRelationshipId: null,
    participants: event.participants.map((p) => ({
      id: p.node.id,
      name: nodeDisplayName(p.node),
      avatarUrl: p.node.avatarUrl,
    })),
    media: event.media,
    storyId: event.storyId,
  };
}

/** Oldest first. Ties are ordered by id so the order is the same on every request. */
export function sortTimelineEvents(events: TimelineEventDto[]): TimelineEventDto[] {
  return [...events].sort((a, b) => {
    const diff = new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime();
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  });
}
