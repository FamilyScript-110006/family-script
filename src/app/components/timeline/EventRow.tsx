"use client";

import type { TimelineEventDto } from "@/lib/tree/timeline-events";
import EventCard from "./EventCard";
import TimelineAvatar from "./TimelineAvatar";

/** "1938": the century small and low, the year large and raised. */
function YearNumeral({ year }: { year: string }) {
  const digits = year.padStart(4, "0");
  return (
    <span aria-hidden="true" className="futura-light flex items-start leading-none text-soft-ivory" style={{ fontSize: "clamp(64px, 11vw, 160px)" }}>
      <span className="translate-y-[0.3em] text-[0.82em]">{digits.slice(0, 2)}</span>
      <span>{digits.slice(2)}</span>
    </span>
  );
}

/**
 * One event in the list. The year is drawn once, on the first event of its
 * year. Events that are not the active one are dimmed. Clicking opens the card.
 */
export default function EventRow({
  event,
  year,
  showYear,
  active,
  expanded,
  onToggle,
  registerRef,
  onEdit,
}: {
  event: TimelineEventDto;
  year: string;
  showYear: boolean;
  active: boolean;
  expanded: boolean;
  onToggle: () => void;
  registerRef: (id: string, el: HTMLElement | null) => void;
  /** Present only for people who may edit: opens the edit / correct dialog. */
  onEdit?: () => void;
}) {
  const cardId = `event-card-${event.id}`;
  const shown = event.participants.slice(0, 3);

  return (
    <article
      ref={(el) => registerRef(event.id, el)}
      data-event-id={event.id}
      data-active={active}
      className={`transition-opacity duration-500 ${showYear ? "border-t border-white/10" : ""} ${active ? "opacity-100" : "opacity-40"}`}
    >
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={expanded ? cardId : undefined}
        onClick={onToggle}
        className={`flex w-full flex-col gap-3 rounded-2xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d98aa8] sm:grid sm:grid-cols-[minmax(150px,32%)_minmax(0,1fr)_auto] sm:items-center sm:gap-x-8 ${
          showYear ? "pb-8 pt-10" : "py-6"
        }`}
      >
        <span className={showYear ? "" : "max-sm:hidden"}>{showYear && <YearNumeral year={year} />}</span>
        <span className="futura-medium break-words text-[clamp(20px,2.2vw,26px)] leading-snug text-soft-ivory">
          <span className="sr-only">{year}: </span>
          {event.title}
        </span>
        <span className="flex -space-x-2 sm:justify-end" aria-hidden="true">
          {shown.map((p) => (
            <TimelineAvatar key={p.id} name={p.name} url={p.avatarUrl} deceased={p.deceased} size={36} className="ring-2 ring-[#2a0a18]" />
          ))}
          {event.participants.length > shown.length && (
            <span className="futura-medium inline-grid size-9 place-items-center rounded-full bg-[#5a1b3a] text-[11px] text-soft-ivory ring-2 ring-[#2a0a18]">
              +{event.participants.length - shown.length}
            </span>
          )}
        </span>
      </button>

      {expanded && <EventCard id={cardId} event={event} onEdit={onEdit} />}
    </article>
  );
}
