import { yearOf } from "@/lib/tree/profile-utils";
import type { TimelineEventDto } from "@/lib/tree/timeline-events";

/** Editorial title block. Scrolls away with the list so the filters keep the screen. */
export default function TimelineHeader({ events, scopeLabel }: { events: TimelineEventDto[]; scopeLabel: string }) {
  const first = yearOf(events[0]?.eventDate);
  const last = yearOf(events[events.length - 1]?.eventDate);
  const span = first && last ? (first === last ? first : `${first} – ${last}`) : null;

  return (
    <header className="px-6 pb-4 pt-10 max-sm:px-4 max-sm:pt-7 md:px-12">
      <p className="futura-medium text-[11px] uppercase tracking-[0.28em] text-soft-ivory/55">The family timeline</p>
      <h1 className="futura-light mt-3 text-[clamp(32px,5vw,56px)] leading-[1.05] text-soft-ivory">Your family, through time</h1>
      <p className="futura-light mt-3 text-[15px] text-soft-ivory/65">
        {events.length === 0
          ? scopeLabel
          : `${events.length} ${events.length === 1 ? "moment" : "moments"}${span ? ` · ${span}` : ""} · ${scopeLabel}`}
      </p>
    </header>
  );
}
