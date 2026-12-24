/**
 * Client-side calls behind the timeline event dialog. It only uses endpoints
 * that already exist, and every one of them enforces OWNER / ADMIN / EDITOR
 * on the server, so hiding the buttons is a courtesy and not the protection.
 *
 * - Custom events: /nodes/[nodeId]/timeline[/eventId][/media]. Those routes are
 *   scoped to a person who takes part in the event, so each call names an
 *   "anchor": one participant (the route also forces that person into the event).
 * - Derived events are never stored. They are corrected where they come from:
 *   birth/death on the TreeNode, marriage/partnership on the Relationship, and the
 *   fallback marriage date on the FamilyProfile. No custom event is ever created
 *   for them.
 */
import type { DatePrecision } from "./profile-utils";
import type { TimelineCategory, TimelineEventDto } from "./timeline-events";
import type { ApiRelationship } from "./types";

export type CustomEventInput = {
  title: string;
  description: string;
  category: TimelineCategory;
  eventDate: string; // ISO
  datePrecision: DatePrecision;
  location: string;
  destination: string;
  participantIds: string[];
};

/** What is already stored for the event being edited. */
export type StoredEvent = { id: string; participantIds: string[] };

const enc = encodeURIComponent;
const nodeBase = (treeId: string, nodeId: string) => `/api/trees/${enc(treeId)}/nodes/${enc(nodeId)}`;

async function call<T = unknown>(method: string, url: string, fallback: string, body?: BodyInit | object): Promise<T | null> {
  const isForm = body instanceof FormData;
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body && !isForm ? { "Content-Type": "application/json" } : undefined,
    body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.message ?? fallback);
  return (json?.data ?? null) as T | null;
}

const blankToNull = (s: string) => s.trim() || null;

/** Leave participants, media and migration details untouched during a memory edit. */
export async function updateMemory(
  treeId: string,
  event: TimelineEventDto,
  fields: Pick<CustomEventInput, "title" | "description" | "category" | "eventDate" | "datePrecision">,
) {
  const anchor = event.participants[0];
  if (!anchor) throw new Error("This memory has no remaining participants.");
  await call("PATCH", `${nodeBase(treeId, anchor.id)}/timeline/${enc(event.id)}`, "Couldn't save this memory.", {
    ...fields,
    title: fields.title.trim(),
    description: blankToNull(fields.description),
  });
}

/**
 * Creates a custom event, or updates one. Returns the event id and the
 * participant to use as the anchor for the photo upload that follows.
 */
export async function saveCustomEvent(
  treeId: string,
  stored: StoredEvent | null,
  input: CustomEventInput,
): Promise<{ eventId: string; anchorId: string }> {
  const ids = [...new Set(input.participantIds)];
  if (ids.length === 0) throw new Error("Choose at least one person who was there.");
  const fields = {
    title: input.title.trim(),
    description: blankToNull(input.description),
    category: input.category,
    eventDate: input.eventDate,
    datePrecision: input.datePrecision,
    location: blankToNull(input.location),
    destination: blankToNull(input.destination),
  };
  const fail = "Couldn't save this event.";

  if (!stored) {
    const anchorId = ids[0];
    const created = await call<{ id?: string }>("POST", `${nodeBase(treeId, anchorId)}/timeline`, fail, { ...fields, participantIds: ids });
    if (!created?.id) throw new Error(fail);
    return { eventId: created.id, anchorId };
  }

  if (stored.participantIds.length === 0) throw new Error("Everyone who was at this event has been removed from the tree, so it can't be edited.");
  // The route always keeps its person in the event and needs them to be in it already.
  const kept = ids.find((id) => stored.participantIds.includes(id));
  const url = (anchor: string) => `${nodeBase(treeId, anchor)}/timeline/${enc(stored.id)}`;
  if (kept) {
    await call("PATCH", url(kept), fail, { ...fields, participantIds: ids });
    return { eventId: stored.id, anchorId: kept };
  }
  // Nobody stays: first add the new people, then drop the old ones through one of them.
  const union = [...new Set([...stored.participantIds, ...ids])];
  await call("PATCH", url(stored.participantIds[0]), fail, { ...fields, participantIds: union });
  await call("PATCH", url(ids[0]), fail, { participantIds: ids });
  return { eventId: stored.id, anchorId: ids[0] };
}

export async function uploadEventPhoto(treeId: string, anchorId: string, eventId: string, file: File) {
  const body = new FormData();
  body.append("file", file);
  await call("POST", `${nodeBase(treeId, anchorId)}/timeline/${enc(eventId)}/media`, "The upload failed.", body);
}

/** Soft-deletes a custom event. Derived events cannot be deleted here. */
export async function deleteCustomEvent(treeId: string, event: Pick<TimelineEventDto, "id" | "participants" | "isDerived">, anchorId?: string) {
  const anchor = anchorId ?? event.participants[0]?.id;
  if (event.isDerived || !anchor) throw new Error("This event can't be deleted.");
  await call("DELETE", `${nodeBase(treeId, anchor)}/timeline/${enc(event.id)}`, "Couldn't delete this event.");
}

/** Where a derived event's date (and place) lives, or null when it has no editable source. */
export function derivedEditsPlace(event: Pick<TimelineEventDto, "source">): boolean {
  return event.source === "BIRTH" || event.source === "DEATH";
}

/**
 * Corrects a derived event at its source:
 * birth/death → TreeNode, marriage/partnership → Relationship,
 * fallback marriage → FamilyProfile (and the spouse's, when it is the same shared date).
 */
export async function correctDerivedEvent(
  treeId: string,
  event: TimelineEventDto,
  change: { eventDate: string; location: string },
  rels: ApiRelationship[] = [],
) {
  const fail = "Couldn't save this correction.";
  const { source, sourceNodeId, sourceRelationshipId } = event;

  if ((source === "BIRTH" || source === "DEATH") && sourceNodeId) {
    const body = source === "BIRTH"
      ? { birthDate: change.eventDate, birthPlace: change.location.trim() }
      : { deathDate: change.eventDate, deathPlace: change.location.trim() };
    await call("PATCH", nodeBase(treeId, sourceNodeId), fail, body);
    return;
  }

  if (sourceRelationshipId) {
    await call("PATCH", `/api/trees/${enc(treeId)}/relationships/${enc(sourceRelationshipId)}`, fail, { startDate: change.eventDate });
    return;
  }

  if (source === "MARRIAGE" && sourceNodeId) {
    await call("PATCH", `${nodeBase(treeId, sourceNodeId)}/family-profile`, fail, { marriageDate: change.eventDate });

    // A couple that recorded the same fallback date is shown as one event, so the
    // spouse's copy must move too or it would come back as a second event.
    const partnerId = event.participants.find((p) => p.id !== sourceNodeId)?.id;
    const partnerHasDatedSpouse = partnerId
      ? rels.some((r) => r.status === "ACTIVE" && r.type === "SPOUSE" && r.startDate && (r.sourceNodeId === partnerId || r.targetNodeId === partnerId))
      : true;
    if (partnerId && !partnerHasDatedSpouse) {
      const partner = await call<{ marriageDate?: string | null }>("GET", `${nodeBase(treeId, partnerId)}/family-profile`, fail);
      const same = partner?.marriageDate && new Date(partner.marriageDate).getTime() === new Date(event.eventDate).getTime();
      if (same) await call("PATCH", `${nodeBase(treeId, partnerId)}/family-profile`, fail, { marriageDate: change.eventDate });
    }
    return;
  }

  throw new Error("This event can't be corrected from here.");
}
