import type { Person, TreeModel } from "./layout";
import type { ApiNode, ApiRelationship, FamilyProfile } from "./types";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function parse(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * "14 March 1938". Dates are read in UTC because that is how they are stored.
 *
 * "Year only" births are saved as 1 January of that year and there is no
 * precision flag, so a 1 January date is shown as just the year. That can hide
 * a genuine 1 January birthday, but it never invents a day and month.
 */
export function formatDate(iso?: string | null): string | null {
  const d = parse(iso);
  if (!d) return null;
  const y = d.getUTCFullYear();
  if (d.getUTCMonth() === 0 && d.getUTCDate() === 1) return String(y);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${y}`;
}

/** Always day + month + year (for audit dates such as "last updated"). */
export function formatDay(iso?: string | null): string | null {
  const d = parse(iso);
  return d ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()].slice(0, 3)} ${d.getUTCFullYear()}` : null;
}

export function yearOf(iso?: string | null): string | null {
  const d = parse(iso);
  return d ? String(d.getUTCFullYear()) : null;
}

export function fullName(n: ApiNode): string {
  return [n.firstName, n.middleName, n.lastName]
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(" ");
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/**
 * Which side of the viewer's family an ancestor is on, from the gender of the
 * viewer's parent they descend through. Returns null when it is not clear
 * (unknown gender, same-gender parents, or an ancestor on both sides).
 */
export function ancestorSide(model: TreeModel, personId: string): "Maternal" | "Paternal" | null {
  if (!model.meId) return null;
  const gender = new Map(model.people.map((p) => [p.id, p.gender]));
  const sides = new Set<"Maternal" | "Paternal">();

  for (const parentId of model.parentsOf.get(model.meId) ?? []) {
    const g = gender.get(parentId);
    const side = g === "FEMALE" ? "Maternal" : g === "MALE" ? "Paternal" : null;
    if (!side || parentId === personId) continue;

    // is personId an ancestor of this parent?
    const seen = new Set<string>([parentId]);
    const queue = [...(model.parentsOf.get(parentId) ?? [])];
    while (queue.length) {
      const id = queue.shift()!;
      if (seen.has(id)) continue;
      seen.add(id);
      if (id === personId) {
        sides.add(side);
        break;
      }
      queue.push(...(model.parentsOf.get(id) ?? []));
    }
  }
  return sides.size === 1 ? [...sides][0] : null;
}

/**
 * "You", or the derived label ("Mother", "Maternal Grandmother"), or null
 * when nothing is known. Never guesses.
 */
export function relationLabel(
  model: TreeModel,
  labels: Map<string, string> | null,
  person: Person,
): string | null {
  if (person.isMe) return "You";
  const label = labels?.get(person.id);
  if (!label) return null;
  if (/grand/i.test(label)) {
    const side = ancestorSide(model, person.id);
    if (side) return `${side} ${label}`;
  }
  return label;
}

export type TimelineItem = {
  key: string;
  date: string; // ISO
  year: string;
  /** Present when the date is more precise than the year. */
  dateLabel: string | null;
  title: string;
};

/**
 * Dated life events for one person, built only from data that exists:
 * birth, death, and marriage / partnership dates.
 */
export function buildTimeline(
  person: Person,
  node: ApiNode,
  rels: ApiRelationship[],
  model: TreeModel,
  profile: FamilyProfile | null,
): TimelineItem[] {
  const items: TimelineItem[] = [];
  const add = (key: string, date: string | null | undefined, title: string) => {
    const year = yearOf(date);
    if (!date || !year) return;
    const label = formatDate(date);
    items.push({ key, date, year, dateLabel: label && label !== year ? label : null, title });
  };

  add("birth", node.birthDate, node.birthPlace ? `Born in ${node.birthPlace}` : "Born");

  let datedMarriage = false;
  for (const r of rels) {
    if (r.type !== "SPOUSE" && r.type !== "PARTNER") continue;
    if (r.sourceNodeId !== person.id && r.targetNodeId !== person.id) continue;
    if (!r.startDate) continue;
    const otherId = r.sourceNodeId === person.id ? r.targetNodeId : r.sourceNodeId;
    const other = model.people.find((p) => p.id === otherId);
    if (!other) continue;
    if (r.type === "SPOUSE") datedMarriage = true;
    add(`rel-${r.id}`, r.startDate, r.type === "SPOUSE" ? `Married ${other.name}` : `Partnered with ${other.name}`);
  }
  if (!datedMarriage) add("marriage", profile?.marriageDate, "Married");

  add("death", node.deathDate, node.deathPlace ? `Passed away in ${node.deathPlace}` : "Passed away");

  return items.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

/** Roving-tabindex keyboard model for a horizontal tab list. */
export function nextTabIndex(key: string, index: number, count: number): number | null {
  switch (key) {
    case "ArrowRight": return (index + 1) % count;
    case "ArrowLeft": return (index - 1 + count) % count;
    case "Home": return 0;
    case "End": return count - 1;
    default: return null;
  }
}
