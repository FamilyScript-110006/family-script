import type { TimelineEventDto } from "@/lib/tree/timeline-events";
import { formatDate } from "@/lib/tree/profile-utils";
import { CATEGORY_LABEL } from "./EventCard";
import TimelineAvatar from "./TimelineAvatar";
import s from "./Editorial.module.css";

export default function EventRow({
  event,
  active,
  expanded,
  onToggle,
  registerRef,
  onEdit,
}: {
  event: TimelineEventDto;
  active: boolean;
  expanded: boolean;
  onToggle: () => void;
  registerRef: (id: string, el: HTMLElement | null) => void;
  onEdit?: () => void;
}) {
  const place = [event.location, event.destination].filter(Boolean).join(" → ");
  const date = formatDate(event.eventDate, event.datePrecision);
  const details =
    event.media.length > 0 ||
    event.participants.length > 0 ||
    !!event.description;
  return (
    <article
      ref={(el) => registerRef(event.id, el)}
      data-event-id={event.id}
      data-active={active}
      className={s.row}
    >
      <div className={s.summary}>
        <div className="min-w-0">
          <p className={s.eyebrow}>
            {[CATEGORY_LABEL[event.category], place]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <h2 className="futura-medium mt-1 text-[clamp(21px,2vw,30px)] leading-tight">
            {event.title}
          </h2>
          {event.description && (
            <p
              className={`futura-light mt-2 whitespace-pre-line text-lg leading-snug ${expanded ? "" : "line-clamp-2"}`}
            >
              {event.description}
            </p>
          )}
          {date && (
            <time
              dateTime={event.eventDate}
              className="mt-3 block text-sm text-white/75"
            >
              {date}
            </time>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="rounded-full border border-white/25 bg-white/5 px-5 py-2 hover:bg-white/15"
              >
                {event.isDerived ? "Correct date" : "Edit Memory"}
              </button>
            )}
            {details && (
              <button
                type="button"
                aria-expanded={expanded}
                onClick={onToggle}
                className="py-2 text-white/80 hover:underline"
              >
                {expanded ? "Show less" : "View details"}
              </button>
            )}
          </div>
        </div>
        <div className={s.faces} aria-hidden="true">
          {event.participants.slice(0, 3).map((p) => (
            <TimelineAvatar
              key={p.id}
              name={p.name}
              url={p.avatarUrl}
              deceased={p.deceased}
              size={40}
              className="ring-2 ring-[#260d18]"
            />
          ))}
          {event.participants.length > 3 && (
            <span>+{event.participants.length - 3}</span>
          )}
        </div>
      </div>
      {expanded && (
        <div className="mt-4">
          <p>{event.participants.map((p) => p.name).join(", ")}</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {event.media.map((photo) => (
              <figure key={photo.id}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  alt={photo.caption || event.title}
                  loading="lazy"
                  src={photo.fileUrl}
                  className="w-full rounded-xl"
                />
                {photo.caption && <figcaption>{photo.caption}</figcaption>}
              </figure>
            ))}
          </div>
        </div>
      )}
    </article>
  );
}
