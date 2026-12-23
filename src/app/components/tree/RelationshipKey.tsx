"use client";

import { useEffect, useId, useRef, useState } from "react";
import { FiChevronDown, FiInfo } from "react-icons/fi";
import { relationshipLines } from "@/lib/tree/relationship-lines";

export default function RelationshipKey({ compact }: { compact: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!panel.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  return (
    <div
      ref={panel}
      className={`absolute top-6 z-40 flex flex-col items-end ${compact ? "max-lg:hidden" : ""}`}
      style={{ right: "calc(var(--panel-w) + 1.5rem)" }}
    >
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        aria-label="Relationship key"
        onClick={() => setOpen(!open)}
        className="flex h-12 items-center gap-2 rounded-full border border-white/15 bg-[#23111d]/95 px-4 text-sm shadow-lg backdrop-blur-xl hover:border-white/30 focus-visible:outline-[#efc47b]"
      >
        <FiInfo size={17} aria-hidden className="text-[#efc47b]" />
        <span className={compact ? "max-2xl:hidden" : "max-md:hidden"}>
          Relationship key
        </span>
        <FiChevronDown
          aria-hidden
          className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div
        id={id}
        aria-hidden={!open}
        inert={!open}
        className={`absolute right-0 top-full grid w-[min(365px,calc(100vw-3rem))] transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <section
            className="fs-scroll mt-2 max-h-[calc(100dvh-11rem)] overflow-y-auto overscroll-contain rounded-2xl border border-white/15 bg-[#23111d]/95 p-5 shadow-xl backdrop-blur-xl"
            aria-label="Relationship key"
            tabIndex={0}
          >
            <h3 className="mb-3 text-xs uppercase tracking-[.16em] text-[#efc47b]">
              Relationship lines
            </h3>
            <ul className="space-y-2.5 text-[13px]">
              {Object.entries(relationshipLines).map(([key, line]) => (
                <li key={key} className="flex items-center gap-3">
                  <svg
                    aria-hidden
                    width="44"
                    height="14"
                    className="shrink-0"
                    stroke={line.color}
                    strokeWidth={line.double ? 1.4 : 1.8}
                    strokeLinecap="round"
                    strokeDasharray={line.dash?.join(" ")}
                  >
                    <path d={line.double ? "M2 5H42 M2 9H42" : "M2 7H42"} />
                  </svg>
                  {line.label}
                </li>
              ))}
            </ul>
            <h3 className="mb-3 mt-4 border-t border-white/10 pt-4 text-xs uppercase tracking-[.16em] text-[#efc47b]">
              People
            </h3>
            <ul className="space-y-2.5 text-[13px]">
              {[
                ["You", "border-2 border-[#e5b65f]"],
                [
                  "Deceased · grayscale photo",
                  "border border-white/40 bg-[#838083]",
                ],
                ["Birth year unknown", "border border-dashed border-[#ccacbf]"],
              ].map(([label, style]) => (
                <li key={label} className="flex items-center gap-3">
                  <span className="grid w-11 place-items-center">
                    <span className={`size-4 rounded-full ${style}`} />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
