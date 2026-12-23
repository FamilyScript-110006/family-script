import type { TimelineEventDto } from "@/lib/tree/timeline-events";

export type Journey = { places: string[]; current: boolean };

export function journeys(
  events: TimelineEventDto[],
  person?: {
    id: string;
    birth?: string | null;
    current?: string | null;
    deceased: boolean;
  },
  people: { id: string; deceased: boolean }[] = [],
): Journey[] {
  const paths = new Map<string, string[]>();
  function stop(id: string, place?: string | null) {
    const name = place?.trim();
    if (!name) return;
    const path = paths.get(id) ?? [];
    if (path.at(-1)?.toLowerCase() !== name.toLowerCase()) path.push(name);
    paths.set(id, path);
  }
  if (person) stop(person.id, person.birth);
  for (const event of events) {
    const ids = person ? [person.id] : event.participants.map((p) => p.id);
    for (const id of ids) {
      stop(id, event.location);
      stop(id, event.destination);
    }
  }
  if (person) stop(person.id, person.current);
  const deceased = new Set(people.filter((p) => p.deceased).map((p) => p.id));
  return Array.from(paths, ([id, places]) => ({
    places,
    current: person ? !person.deceased : !deceased.has(id),
  }));
}
