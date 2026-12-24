
"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

const HIDE_DELAY_MS = 400;
const ZONE_HEIGHT_PX = 24;

function useMedia(query: string, initial = false) {
  const [matches, setMatches] = useState(initial);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const update = () => setMatches(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, [query]);
  return matches;
}

type Props = {
  /** Your existing top bar (search, Create, chat, bell, avatar). Unchanged. */
  children: ReactNode;
  /** Pass true while the Create dropdown (or any popover) is open. */
  keepOpen?: boolean;
};

export default function AutoHideTopBar({ children, keepOpen = false }: Props) {
  const [visible, setVisible] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinnedRef = useRef(false);

  const noHover = useMedia("(hover: none)");
  const reduceMotion = useMedia("(prefers-reduced-motion: reduce)");

  const clearTimer = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  const show = useCallback(() => {
    clearTimer();
    setVisible(true);
  }, [clearTimer]);

  const scheduleHide = useCallback(() => {
    clearTimer();
    timer.current = setTimeout(() => setVisible(false), HIDE_DELAY_MS);
  }, [clearTimer]);

  useEffect(() => clearTimer, [clearTimer]);

  // Don't hide on reveal. Only restart the countdown after a pinned popover/focus closes.
  useEffect(() => {
    const pinned = keepOpen || focusInside;
    const wasPinned = pinnedRef.current;
    pinnedRef.current = pinned;

    if (pinned) {
      clearTimer();
    } else if (wasPinned && visible && !noHover) {
      scheduleHide();
    }
  }, [keepOpen, focusInside, visible, noHover, clearTimer, scheduleHide]);

  const pinned = keepOpen || focusInside;
  const shown = visible || pinned;

  const onEnter = (e: React.PointerEvent) => {
    if (e.pointerType === "touch") return; // touch uses the handle instead
    show();
  };
  const onLeave = (e: React.PointerEvent) => {
    if (e.pointerType === "touch" || pinned) return;
    scheduleHide();
  };

  const hiddenStyle = reduceMotion ? "" : "-translate-y-full";

  return (
    <>
      {/* invisible hover zone (mouse) */}
      {!noHover && (
        <div
          aria-hidden
          className="fixed inset-x-0 top-0 z-[2100]"
          style={{ height: ZONE_HEIGHT_PX }}
          onPointerEnter={onEnter}
          onPointerLeave={onLeave}
        />
      )}

      {/* handle (touch) */}
      {noHover && (
        <button
          type="button"
          aria-label={shown ? "Hide top bar" : "Show top bar"}
          aria-expanded={shown}
          onClick={() => setVisible((v) => !v)}
          className="fixed left-1/2 top-1 z-[2110] h-5 w-14 -translate-x-1/2 rounded-full bg-white/25 backdrop-blur-sm"
        >
          <span className="mx-auto block h-1 w-8 rounded-full bg-white/80" />
        </button>
      )}

      <div
        onPointerEnter={onEnter}
        onPointerLeave={onLeave}
        onFocus={() => setFocusInside(true)}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusInside(false);
        }}
        className={`fixed inset-x-0 top-0 z-[2105] transition-[transform,opacity] duration-[180ms] ease-in-out ${
          shown ? "translate-y-0 opacity-100" : `${hiddenStyle} pointer-events-none opacity-0`
        }`}
      >
        {children}
      </div>
    </>
  );
}
