"use client";

import { useEffect, useRef } from "react";

import type { TimelineParticipantDto } from "@/lib/tree/timeline-events";
import TimelineAvatar from "./TimelineAvatar";

/**
 * Everyone in the events currently shown, earliest first. The people in the
 * active event are lit; the rest are dimmed. The strip scrolls sideways when
 * the cast is long, and follows the active event.
 */
export default function CastStrip({
  cast,
  activeIds,
}: {
  cast: TimelineParticipantDto[];
  activeIds: ReadonlySet<string>;
}) {
  const strip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = strip.current;
    const lit = el?.querySelector<HTMLElement>("[data-lit=true]");
    if (!el || !lit) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: lit.offsetLeft - el.clientWidth / 2 + lit.offsetWidth / 2, behavior: reduce ? "auto" : "smooth" });
  }, [activeIds]);

  if (cast.length === 0) return null;

  return (
    <div ref={strip} className="overflow-x-auto px-6 pb-2 pt-4 [scrollbar-width:none] max-sm:px-4 max-sm:pt-2 [&::-webkit-scrollbar]:hidden">
      <ul aria-label="People in this moment" className="relative mx-auto flex w-max items-start gap-10 max-sm:gap-6">
        {/* the thread the people hang on, from the first avatar to the last; sits behind them */}
        <li aria-hidden="true" className="pointer-events-none absolute left-7 right-7 top-5 h-px bg-white/15" />
        {cast.map((person) => {
          const lit = activeIds.has(person.id);
          return (
            <li
              key={person.id}
              data-lit={lit}
              aria-current={lit ? "true" : undefined}
              className="relative flex w-14 shrink-0 flex-col items-center gap-1.5"
            >
              {/* dimmed with a filter, not opacity, so the thread never shows through */}
              <span className={`flex transition-[filter] duration-500 ${lit ? "" : "[filter:brightness(0.5)_saturate(0.6)]"}`}>
                <TimelineAvatar name={person.name} url={person.avatarUrl} deceased={person.deceased} size={40} className={lit ? "ring-2 ring-soft-ivory/80" : ""} />
              </span>
              <span className={`futura-medium w-full truncate text-center text-[10px] transition-colors duration-500 ${lit ? "text-soft-ivory" : "text-soft-ivory/40"}`}>
                {person.name.split(" ")[0]}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
