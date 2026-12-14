"use client";

import { useEffect, useRef } from "react";

import { nextTabIndex, yearOf } from "@/lib/tree/profile-utils";
import type { TimelineEventDto } from "@/lib/tree/timeline-events";

import EventCard from "./EventCard";

const navButton =
  "futura-medium rounded-full border border-white/25 px-4 py-2 text-[13px] text-soft-ivory transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8] disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:bg-transparent";

function monthOf(event: TimelineEventDto): string | null {
  if (event.datePrecision === "YEAR") return null;
  const d = new Date(event.eventDate);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleString("en", { month: "long", timeZone: "UTC" });
}

/** Spacing of the labelled (major) ticks: the smallest "nice" step that keeps about seven labels or fewer. */
const NICE_STEPS = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500];
const PEEK = 96; // how much of the neighbouring card stays visible when the strip scrolls

/**
 * A ruler over the real date range of the events (first event at the left end, last at the right).
 * Minor ticks are years (decades for very long spans), major ticks carry a year label, and the
 * tall ticks are the events themselves, so clusters of events show up as clusters of ticks.
 * Clicking it selects the nearest event. Keyboard users use the arrows and the buttons instead.
 */
function TimelineRuler({ events, activeIndex, onSelect }: { events: TimelineEventDto[]; activeIndex: number; onSelect: (id: string) => void }) {
  const times = events.map((e) => new Date(e.eventDate).getTime());
  const dated = times.filter((t) => Number.isFinite(t));
  if (dated.length < 2) return null;

  const min = Math.min(...dated);
  const max = Math.max(...dated);
  const span = max - min;
  const pos = (t: number) => (span > 0 ? ((t - min) / span) * 100 : 0);
  const firstYear = new Date(min).getUTCFullYear();
  const lastYear = new Date(max).getUTCFullYear();
  const years = lastYear - firstYear;
  const unit = years <= 150 ? 1 : 10;
  const step = NICE_STEPS.find((s) => s >= unit && years / s <= 7) ?? 1000;

  const minor: number[] = [];
  const major: Array<{ left: number; year: number }> = [];
  for (let y = Math.ceil((firstYear + 1) / unit) * unit; y <= lastYear; y += unit) {
    const left = pos(Date.UTC(y, 0, 1));
    if (left <= 0 || left >= 100) continue;
    // labels stay clear of the two end labels
    if (y % step === 0 && left > 6 && left < 94) major.push({ left, year: y });
    else minor.push(left);
  }
  const ends = [{ left: 0, year: firstYear }, ...(lastYear !== firstYear ? [{ left: 100, year: lastYear }] : [])];
  const labels = [...ends, ...major].sort((a, b) => a.left - b.left);

  const pick = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    if (box.width === 0) return;
    const at = min + Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) * span;
    let best = -1;
    times.forEach((t, i) => {
      if (Number.isFinite(t) && (best < 0 || Math.abs(t - at) < Math.abs(times[best] - at))) best = i;
    });
    if (best >= 0) onSelect(events[best].id);
  };

  return (
    <div aria-hidden="true" className="mt-8 px-6 max-sm:px-4 md:px-12">
      <div className="border-t border-white/15 pt-3">
        <div onClick={pick} className="relative h-10 cursor-pointer">
          {minor.map((left) => (
            <span key={`m${left}`} className="absolute bottom-0 h-1.5 w-px bg-white/25" style={{ left: `${left}%` }} />
          ))}
          {major.map(({ left, year }) => (
            <span key={`y${year}`} className="absolute bottom-0 h-3.5 w-px bg-white/45" style={{ left: `${left}%` }} />
          ))}
          {times.map((t, i) =>
            Number.isFinite(t) && i !== activeIndex ? (
              <span key={events[i].id} className="absolute bottom-0 h-6 w-px bg-soft-ivory/70" style={{ left: `${pos(t)}%` }} />
            ) : null,
          )}
          {Number.isFinite(times[activeIndex]) && (
            <span className="absolute bottom-0 h-10 w-0.5 -translate-x-1/2 bg-white" style={{ left: `${pos(times[activeIndex])}%` }} />
          )}
        </div>
        <div className="relative mt-2 h-4">
          {labels.map(({ left, year }, i) => (
            <span
              key={`l${year}`}
              className={`futura-medium absolute -translate-x-1/2 text-[10px] text-soft-ivory/60 ${i > 0 && i < labels.length - 1 && i % 2 === 1 ? "max-sm:hidden" : ""}`}
              style={{ left: `${left}%` }}
            >
              {year}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * The same events as the Editorial list, as a row of cards. The active card is
 * enlarged; "Open story" shows its details (the Editorial EventCard) below.
 * Selection is controlled by the parent, so it is shared with Editorial.
 */
export default function FilmstripView({
  events,
  activeId,
  expandedId,
  onSelect,
  onToggle,
  onEdit,
}: {
  events: TimelineEventDto[];
  activeId: string | null;
  expandedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string) => void;
  /** Present only for people who may edit. */
  onEdit?: (event: TimelineEventDto) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);

  const found = events.findIndex((e) => e.id === activeId);
  const index = found < 0 ? 0 : found;
  const active = events[index];

  // Left-aligned strip: scroll only when the active card is out of view, keeping a peek of its neighbour.
  useEffect(() => {
    const el = strip.current;
    const card = list.current?.querySelector<HTMLElement>(`[data-film-index="${index}"]`);
    if (!el || !card) return;
    const left = card.offsetLeft;
    const right = left + card.offsetWidth;
    let target: number | null = null;
    if (left < el.scrollLeft + PEEK / 2) target = index === 0 ? 0 : Math.max(0, left - PEEK);
    else if (right > el.scrollLeft + el.clientWidth - PEEK / 2) target = right + (index === events.length - 1 ? 24 : PEEK) - el.clientWidth;
    if (target === null) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: target, behavior: reduce ? "auto" : "smooth" });
  }, [index, events]);

  if (!active) return null;

  const cardId = `event-card-${active.id}`;
  const expanded = expandedId === active.id;

  const go = (to: number, focus = false) => {
    const target = events[to];
    if (!target) return;
    onSelect(target.id);
    if (focus) requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-film-index="${to}"]`)?.focus({ preventScroll: true }));
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLUListElement>) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-film-index]")?.dataset.filmIndex;
    if (from === undefined) return;
    const to = nextTabIndex(e.key, Number(from), events.length);
    if (to === null) return;
    e.preventDefault();
    go(to, true);
  };

  return (
    <div className="pb-16 pt-8 max-sm:pt-5">
      <div ref={strip} className="overflow-x-auto py-6 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <ul ref={list} aria-label="Family moments" onKeyDown={onKeyDown} className="relative flex w-max items-center gap-4 px-6 max-sm:gap-3 max-sm:px-4 md:px-12">
          {events.map((event, i) => {
            const isActive = i === index;
            const photo = event.media[0]?.fileUrl;
            const month = monthOf(event);
            return (
              <li key={event.id} className="shrink-0">
                <button
                  type="button"
                  data-film-index={i}
                  tabIndex={isActive ? 0 : -1}
                  aria-current={isActive ? "true" : undefined}
                  aria-label={`${yearOf(event.eventDate) ?? ""}: ${event.title}`}
                  onClick={() => onSelect(event.id)}
                  className={`relative block aspect-[3/4] overflow-hidden rounded-[20px] bg-[linear-gradient(160deg,#5a1b3a,#2a0a18)] text-left transition-opacity duration-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#d98aa8] ${
                    isActive ? "w-[min(300px,72vw)] opacity-100 shadow-2xl" : "w-[132px] opacity-45 hover:opacity-70 max-sm:w-[96px]"
                  }`}
                >
                  {photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photo} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
                  )}
                  <span aria-hidden="true" className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-black/70" />
                  <span aria-hidden="true" className="futura-light absolute left-3 top-2 leading-none text-soft-ivory" style={{ fontSize: isActive ? 44 : 22 }}>
                    {yearOf(event.eventDate)}
                  </span>
                  {isActive && month && (
                    <span aria-hidden="true" className="futura-medium absolute right-3 top-3 text-[11px] uppercase tracking-[0.22em] text-soft-ivory/85">
                      {month}
                    </span>
                  )}
                  <span
                    aria-hidden="true"
                    className={`futura-medium absolute inset-x-2 bottom-2 break-words rounded-lg bg-black/45 px-2 py-2 text-center text-soft-ivory backdrop-blur-sm ${
                      isActive ? "text-[15px]" : "line-clamp-3 text-[10px]"
                    }`}
                  >
                    {event.title}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="flex items-center justify-center gap-3 px-4">
        <button type="button" className={navButton} disabled={index === 0} onClick={() => go(index - 1)} aria-label="Previous moment">
          ‹ <span className="max-sm:sr-only">Previous</span>
        </button>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? cardId : undefined}
          onClick={() => onToggle(active.id)}
          className={`${navButton} uppercase tracking-[0.14em]`}
        >
          {expanded ? "Hide story" : "Open story"}
        </button>
        <button type="button" className={navButton} disabled={index === events.length - 1} onClick={() => go(index + 1)} aria-label="Next moment">
          <span className="max-sm:sr-only">Next</span> ›
        </button>
      </div>

      <TimelineRuler events={events} activeIndex={index} onSelect={onSelect} />

      {expanded && (
        <div className="mx-auto mt-8 max-w-4xl px-6 max-sm:px-4">
          <EventCard id={cardId} event={active} onEdit={onEdit ? () => onEdit(active) : undefined} />
        </div>
      )}
    </div>
  );
}
