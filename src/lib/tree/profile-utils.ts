import type { Person, TreeModel } from "./layout";
import type { ApiNode } from "./types";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function parse(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type DatePrecision = "YEAR" | "MONTH" | "DAY";

/**
 * "14 March 1938". Dates are read in UTC because that is how they are stored.
 *
 * Pass `precision` (timeline events carry one) to show exactly what was
 * recorded: "1938", "March 1938" or "14 March 1938". Without it (birth and
 * death dates have no precision flag) a 1 January date is shown as just the
 * year. That can hide a genuine 1 January birthday, but it never invents a
 * day and month.
 */
export function formatDate(iso?: string | null, precision?: DatePrecision): string | null {
  const d = parse(iso);
  if (!d) return null;
  const y = d.getUTCFullYear();
  if (precision === "YEAR") return String(y);
  if (precision === "MONTH") return `${MONTHS[d.getUTCMonth()]} ${y}`;
  if (precision === "DAY") return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${y}`;
  if (d.getUTCMonth() === 0 && d.getUTCDate() === 1) return String(y);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${y}`;
}

/**
 * Precision of a date that was stored without one (birth, death, marriage):
 * 1 January means "year only", the 1st of any other month means "month only".
 * Always UTC, matching how the dates are saved.
 */
export function inferPrecision(date: Date): DatePrecision {
  if (date.getUTCMonth() === 0 && date.getUTCDate() === 1) return "YEAR";
  if (date.getUTCDate() === 1) return "MONTH";
  return "DAY";
}

/**
 * Value for an <input type="number | month | date"> holding `iso`
 * ("1938", "1938-03" or "1938-03-14"), or "" when the date is missing.
 */
export function toDateInputValue(iso: string | null | undefined, precision: DatePrecision): string {
  const d = parse(iso);
  if (!d) return "";
  const y = String(d.getUTCFullYear()).padStart(4, "0");
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return precision === "YEAR" ? y : precision === "MONTH" ? `${y}-${m}` : `${y}-${m}-${day}`;
}

/**
 * The inverse of `toDateInputValue`: a UTC ISO timestamp for the form value,
 * or null when it is empty or not a real date (e.g. "2024-02-31").
 */
export function dateInputToIso(value: string, precision: DatePrecision): string | null {
  const v = value.trim();
  if (!v) return null;
  const parts = v.split("-");
  const expected = precision === "YEAR" ? 1 : precision === "MONTH" ? 2 : 3;
  if (parts.length !== expected || !parts.every((x) => /^\d+$/.test(x))) return null;
  const [y, m = 1, d = 1] = parts.map(Number);
  const date = new Date(0); // 00:00 UTC; setUTCFullYear avoids Date.UTC's 0-99 => 19xx quirk
  date.setUTCFullYear(y, m - 1, d);
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString();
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
    const side = parentId === model.motherId ? "Maternal" : parentId === model.fatherId ? "Paternal"
      : g === "FEMALE" ? "Maternal" : g === "MALE" ? "Paternal" : null;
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
