import { formatDate } from "@/lib/tree/profile-utils";
import type { TimelineCategory, TimelineEventDto } from "@/lib/tree/timeline-events";
import TimelineAvatar from "./TimelineAvatar";

export const CATEGORY_LABEL: Record<TimelineCategory, string> = {
  BIRTH: "Births",
  MARRIAGE: "Marriages",
  MIGRATION: "Migrations",
  EDUCATION: "Education",
  CAREER: "Career",
  LOSS: "Loss",
  MILESTONE: "Milestones",
  OTHER: "Moments",
};

const MAX_PHOTOS = 5;

/** The details of one event: where and when, what happened, who was there, and its photos. */
export default function EventCard({ id, event, onEdit }: { id: string; event: TimelineEventDto; onEdit?: () => void }) {
  const place = event.location && event.destination ? `${event.location} → ${event.destination}` : event.location ?? event.destination;
  const date = formatDate(event.eventDate, event.datePrecision);
  const photos = event.media.slice(0, MAX_PHOTOS);
  const hiddenPhotos = event.media.length - photos.length;

  return (
    <div
      id={id}
      role="region"
      aria-label={`Details: ${event.title}`}
      className={`mb-8 grid gap-6 rounded-[20px] border border-white/15 bg-white/[0.06] p-5 max-sm:p-4 ${photos.length > 0 ? "md:grid-cols-[minmax(0,340px)_minmax(0,1fr)]" : ""}`}
    >
      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {photos.map((photo, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={photo.id}
              src={photo.fileUrl}
              alt={photo.caption || event.title}
              loading="lazy"
              className={`w-full rounded-xl object-cover ${i === 0 ? "col-span-2 aspect-[4/3]" : "aspect-square"}`}
            />
          ))}
          {hiddenPhotos > 0 && <p className="col-span-2 text-[12px] text-soft-ivory/55">+{hiddenPhotos} more {hiddenPhotos === 1 ? "photo" : "photos"}</p>}
        </div>
      )}

      <div className="min-w-0">
        <p className="futura-medium break-words text-[11px] uppercase tracking-[0.22em] text-soft-ivory/55">
          {[CATEGORY_LABEL[event.category], place].filter(Boolean).join(" · ")}
        </p>
        <h3 className="futura-medium mt-2 break-words text-[24px] leading-tight text-soft-ivory">{event.title}</h3>
        {date && <p className="futura-light mt-1 text-[14px] text-soft-ivory/65">{date}</p>}
        {event.description && <p className="futura-light mt-3 whitespace-pre-line break-words text-[15px] leading-relaxed text-soft-ivory/80">{event.description}</p>}

        {event.participants.length > 0 && (
          <ul aria-label="Who was there" className="mt-4 flex flex-wrap gap-2">
            {event.participants.map((p) => (
              <li key={p.id} className="futura-medium flex items-center gap-2 rounded-full border border-white/15 py-1 pl-1 pr-3 text-[12px] text-soft-ivory">
                <TimelineAvatar name={p.name} url={p.avatarUrl} deceased={p.deceased} size={22} />
                {p.name}
              </li>
            ))}
          </ul>
        )}

        {onEdit && (
          <div className="mt-5">
            {event.isDerived ? (
              <button type="button" onClick={onEdit} className="futura-medium text-[14px] text-soft-ivory underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d98aa8]">
                Correct this date
              </button>
            ) : (
              <button type="button" onClick={onEdit} className="futura-medium rounded-full border border-white/25 px-5 py-2 text-[14px] text-soft-ivory transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]">
                Edit event
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
