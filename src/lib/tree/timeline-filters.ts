import { visibleIds, type TreeModel } from "./layout";
import { yearOf } from "./profile-utils";
import type { TimelineEventDto, TimelineParticipantDto } from "./timeline-events";
import type { TreeFilter } from "./types";

/**
 * Filtering for the /timeline page. Pure functions, no React, so the rules
 * can be read (and tested) in one place.
 *
 * Scope decides WHOSE events are shown (it reuses `visibleIds` from the tree
 * view, so "Mother's side" means the same thing on both pages). Category then
 * narrows the scoped events. Category counts are taken from the scoped events.
 */

export type TimelineScope = Extract<TreeFilter, "everyone" | "mother" | "father" | "descendants" | "mine">;

export const SCOPES: ReadonlyArray<{ id: TimelineScope; label: string; personal: boolean }> = [
  { id: "everyone", label: "Everyone", personal: false },
  { id: "mother", label: "Mother’s side", personal: true },
  { id: "father", label: "Father’s side", personal: true },
  { id: "descendants", label: "Descendants", personal: true },
  { id: "mine", label: "Mine", personal: true },
];

export type CategoryFilter = "all" | "births" | "marriages" | "migrations" | "stories" | "loss";

export const CATEGORY_FILTERS: ReadonlyArray<{ id: CategoryFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "births", label: "Births" },
  { id: "marriages", label: "Marriages" },
  { id: "migrations", label: "Migrations" },
  { id: "stories", label: "Stories" },
  { id: "loss", label: "Loss" },
];

/**
 * "Stories" is not a category of its own: it is any event linked to a story
 * (`storyId`), so one event can be both a Migration and a Story.
 */
export function matchesCategory(event: TimelineEventDto, filter: CategoryFilter): boolean {
  switch (filter) {
    case "all": return true;
    case "births": return event.category === "BIRTH";
    case "marriages": return event.category === "MARRIAGE";
    case "migrations": return event.category === "MIGRATION";
    case "stories": return Boolean(event.storyId);
    case "loss": return event.category === "LOSS";
  }
}

/** Events involving at least one person in the scope. `model` is null until the tree has loaded. */
export function filterByScope(events: TimelineEventDto[], model: TreeModel | null, scope: TimelineScope): TimelineEventDto[] {
  const ids = model ? visibleIds(model, scope) : null; // null = everyone
  return ids ? events.filter((e) => e.participants.some((p) => ids.has(p.id))) : events;
}

/** Counts for every category chip, from the already-scoped events. Overlapping filters are counted in each. */
export function categoryCounts(scoped: TimelineEventDto[]): Record<CategoryFilter, number> {
  const counts: Record<CategoryFilter, number> = { all: scoped.length, births: 0, marriages: 0, migrations: 0, stories: 0, loss: 0 };
  for (const e of scoped) for (const { id } of CATEGORY_FILTERS) if (id !== "all" && matchesCategory(e, id)) counts[id] += 1;
  return counts;
}

/** Consecutive events in the same (UTC) year, in the order given. Events without a usable date are dropped. */
export function groupByYear(events: TimelineEventDto[]): Array<{ year: string; events: TimelineEventDto[] }> {
  const groups: Array<{ year: string; events: TimelineEventDto[] }> = [];
  for (const event of events) {
    const year = yearOf(event.eventDate);
    if (!year) continue;
    const last = groups[groups.length - 1];
    if (last?.year === year) last.events.push(event);
    else groups.push({ year, events: [event] });
  }
  return groups;
}

/** Everyone who takes part in these events, in the order they first appear (earliest event first). */
export function castFrom(events: TimelineEventDto[]): TimelineParticipantDto[] {
  const seen = new Map<string, TimelineParticipantDto>();
  for (const event of events) for (const p of event.participants) if (!seen.has(p.id)) seen.set(p.id, p);
  return [...seen.values()];
}
