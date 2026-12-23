"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { buildTreeModel, isPersonDeceased } from "@/lib/tree/layout";
import {
  SCOPES,
  castFrom,
  categoryCounts,
  filterByScope,
  groupByYear,
  matchesCategory,
  type CategoryFilter as CategoryId,
  type TimelineScope,
} from "@/lib/tree/timeline-filters";
import { nodeDisplayName, sortTimelineEvents, type TimelineEventDto, type TimelineResponse } from "@/lib/tree/timeline-events";
import type { ApiNode, ApiRelationship } from "@/lib/tree/types";

import CastStrip from "./CastStrip";
import EventRow from "./EventRow";
import TimelineEventDialog from "./TimelineEventDialog";
import FilmstripView from "./FilmstripView";
import { CategoryFilter, ScopeFilter, ViewSwitcher, type TimelineViewId } from "./TimelineFilters";
import TimelineHeader from "./TimelineHeader";

class LoadError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new LoadError(json?.message ?? "Could not load the timeline.", res.status);
  return (json?.data ?? json) as T;
}

type Loaded = { events: TimelineEventDto[]; nodes: ApiNode[]; rels: ApiRelationship[]; canEdit: boolean };

const NO_IDS: ReadonlySet<string> = new Set();

/** The /timeline page body: loads the family's events, filters them, and keeps track of the event in view. */
export default function TimelineView({ treeId, userId }: { treeId: string; userId: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  // The timeline endpoint answers 400 for trees that are not family trees.
  const [unsupported, setUnsupported] = useState(false);
  const [scope, setScope] = useState<TimelineScope>("everyone");
  const [category, setCategory] = useState<CategoryId>("all");
  const [view, setView] = useState<TimelineViewId>("editorial");
  const [activeId, setActiveId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // null = closed; { event: null } = add; { event } = edit or correct that event.
  const [dialog, setDialog] = useState<{ event: TimelineEventDto | null } | null>(null);
  const [notice, setNotice] = useState("");
  // After an edit the list reloads in place: keep the scroll position and the open card.
  const keepPlace = useRef(false);

  const scroller = useRef<HTMLDivElement>(null);
  const rows = useRef(new Map<string, HTMLElement>());
  const registerRef = useCallback((id: string, el: HTMLElement | null) => {
    if (el) rows.current.set(id, el);
    else rows.current.delete(id);
  }, []);

  const load = useCallback(async () => {
    setError("");
    setUnsupported(false);
    try {
      const [timeline, nodes, rels] = await Promise.all([
        getJson<TimelineResponse>(`/api/trees/${treeId}/timeline`),
        getJson<ApiNode[]>(`/api/trees/${treeId}/nodes`),
        getJson<ApiRelationship[]>(`/api/trees/${treeId}/relationships`),
      ]);
      const deceased = new Set(nodes.filter(isPersonDeceased).map(node => node.id));
      const events = sortTimelineEvents(timeline.events).map(event => ({
        ...event,
        participants: event.participants.map(p => ({ ...p, deceased: deceased.has(p.id) })),
      }));
      setData({ events, nodes, rels, canEdit: Boolean(timeline.viewer?.canEdit) });
    } catch (e) {
      keepPlace.current = false;
      if (e instanceof LoadError && e.status === 400) setUnsupported(true);
      else setError(e instanceof Error ? e.message : "Could not load the timeline.");
    }
  }, [treeId]);

  useEffect(() => {
    void load();
  }, [load]);

  const model = useMemo(() => (data ? buildTreeModel(data.nodes, data.rels, userId) : null), [data, userId]);
  // buildTreeModel falls back to the oldest person when nobody is linked to the viewer,
  // so "has a node" has to be read from the link itself, not from model.meId.
  const hasLinkedNode = Boolean(data?.nodes.some((n) => n.linkedUserId === userId));

  const scoped = useMemo(() => (data ? filterByScope(data.events, model, scope) : []), [data, model, scope]);
  const counts = useMemo(() => categoryCounts(scoped), [scoped]);
  const visible = useMemo(() => scoped.filter((e) => matchesCategory(e, category)), [scoped, category]);
  const groups = useMemo(() => groupByYear(visible), [visible]);
  const cast = useMemo(() => castFrom(visible), [visible]);

  const activeEvent = visible.find((e) => e.id === activeId) ?? visible[0] ?? null;
  const activeIds = useMemo(
    () => (activeEvent ? new Set(activeEvent.participants.map((p) => p.id)) : NO_IDS),
    [activeEvent],
  );

  // A new list starts at the top, with the earliest event active and nothing open.
  useEffect(() => {
    if (keepPlace.current) {
      keepPlace.current = false;
      return;
    }
    setActiveId(visible[0]?.id ?? null);
    setExpandedId(null);
    scroller.current?.scrollTo({ top: 0 });
  }, [visible]);

  // Coming back to Editorial: bring the (shared) active event to the middle before the observer starts.
  useEffect(() => {
    const root = scroller.current;
    const el = activeEvent ? rows.current.get(activeEvent.id) : null;
    if (view !== "editorial" || !root || !el) return;
    const box = root.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    root.scrollTop += r.top - box.top - box.height / 2 + r.height / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  // The active event is the one crossing a thin band in the middle of the scroll area (Editorial only).
  // The list ends with plenty of space (pb-[45vh]) so the last events can scroll up into that band.
  useEffect(() => {
    const root = scroller.current;
    if (view !== "editorial" || !root || visible.length === 0 || typeof IntersectionObserver === "undefined") return;
    const crossing = new Set<string>();
    const pick = () => {
      let current = visible.find((e) => crossing.has(e.id)); // earliest, if two meet in the band
      if (!current) {
        // The band fell in a gap (or the list was jumped through): use the last event above its middle.
        const box = root.getBoundingClientRect();
        const middle = box.top + box.height / 2;
        for (const e of visible) {
          const el = rows.current.get(e.id);
          if (el && el.getBoundingClientRect().top <= middle) current = e;
        }
      }
      if (current) setActiveId(current.id);
    };
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.eventId;
          if (!id) continue;
          if (entry.isIntersecting) crossing.add(id);
          else crossing.delete(id);
        }
        pick();
      },
      { root, rootMargin: "-45% 0px -45% 0px", threshold: 0 },
    );
    // Observer callbacks only fire when a row enters or leaves the band, which a jump to the end of the list can skip.
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        pick();
      });
    };
    root.addEventListener("scroll", onScroll, { passive: true });
    rows.current.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      root.removeEventListener("scroll", onScroll);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [visible, view]);

  const canEdit = Boolean(data?.canEdit);
  const people = useMemo(() => (data?.nodes ?? []).map((n) => ({ id: n.id, name: nodeDisplayName(n) })), [data]);
  const afterEdit = useCallback(() => {
    keepPlace.current = true;
    return load();
  }, [load]);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  const scopeLabel = SCOPES.find((s) => s.id === scope)?.label ?? "Everyone";
  const loading = !data && !error && !unsupported;
  const reset = () => {
    setScope("everyone");
    setCategory("all");
  };

  return (
    <section
      aria-label="Family timeline"
      className="flex h-full min-h-0 flex-col bg-[radial-gradient(ellipse_at_68%_22%,#3e1125_0%,#2a0a18_52%,#1c0810_100%)] text-soft-ivory"
    >
      {data && (
        <div className="shrink-0 border-b border-white/10 bg-black/20 backdrop-blur-sm">
          <CastStrip cast={cast} activeIds={activeIds} />
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 max-sm:gap-2 max-sm:px-3 max-sm:py-2">
            <ScopeFilter value={scope} onChange={setScope} hasLinkedNode={hasLinkedNode} />
            <div className="flex min-w-0 max-w-full items-center gap-3 max-sm:w-full">
              {canEdit && <AddEventButton onClick={() => setDialog({ event: null })} />}
              <ViewSwitcher value={view} onChange={setView} />
            </div>
          </div>
          <div className="px-6 pb-3 max-sm:px-3 max-sm:pb-2">
            <CategoryFilter value={category} counts={counts} onChange={setCategory} />
          </div>
        </div>
      )}

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {loading && <TimelineSkeleton />}

        {unsupported && (
          <EmptyState
            title="Timelines are available for family trees"
            body="This tree isn’t a family tree, so there is no family timeline to show."
            action={<Link href="/tree" className="futura-medium mt-5 inline-block rounded-full border border-white/25 px-5 py-2 text-[13px] hover:bg-white/10">Open the tree</Link>}
          />
        )}

        {error && (
          <div role="alert" className="mx-auto mt-16 max-w-md rounded-2xl border border-white/15 bg-white/[0.05] px-6 py-8 text-center">
            <p className="futura-medium text-[16px]">The timeline couldn&rsquo;t be loaded.</p>
            <p className="futura-light mt-2 text-[14px] text-soft-ivory/65">{error}</p>
            <button
              type="button"
              onClick={() => void load()}
              className="futura-medium mt-5 rounded-full border border-white/25 px-5 py-2 text-[13px] hover:bg-white/10"
            >
              Try again
            </button>
          </div>
        )}

        {data && (
          <>
            {view === "editorial" && <TimelineHeader events={visible} scopeLabel={scopeLabel} />}
            {data.events.length === 0 ? (
              <EmptyState
                title="No moments on the timeline yet"
                body="Births, marriages and losses appear here once dates are added to the people in your tree."
                action={
                  <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                    <Link href="/tree" className="futura-medium inline-block rounded-full border border-white/25 px-5 py-2 text-[13px] hover:bg-white/10">Open the tree</Link>
                    {canEdit && <AddEventButton onClick={() => setDialog({ event: null })} />}
                  </div>
                }
              />
            ) : visible.length === 0 ? (
              <EmptyState
                title="Nothing matches these filters"
                body="Try another side of the family or a different kind of moment."
                action={<button type="button" onClick={reset} className="futura-medium mt-5 rounded-full border border-white/25 px-5 py-2 text-[13px] hover:bg-white/10">Show everyone</button>}
              />
            ) : view === "filmstrip" ? (
              <FilmstripView
                events={visible}
                activeId={activeEvent?.id ?? null}
                expandedId={expandedId}
                onSelect={(id) => {
                  if (id !== activeEvent?.id) setExpandedId(null);
                  setActiveId(id);
                }}
                onToggle={(id) => setExpandedId((cur) => (cur === id ? null : id))}
                onEdit={canEdit ? (event) => setDialog({ event }) : undefined}
              />
            ) : (
              <div className="px-6 pb-[45vh] max-sm:px-4 md:px-12">
                {groups.map((group) =>
                  group.events.map((event, i) => (
                    <EventRow
                      key={event.id}
                      event={event}
                      year={group.year}
                      showYear={i === 0}
                      active={event.id === activeEvent?.id}
                      expanded={expandedId === event.id}
                      onToggle={() => setExpandedId((cur) => (cur === event.id ? null : event.id))}
                      registerRef={registerRef}
                      onEdit={canEdit ? () => setDialog({ event }) : undefined}
                    />
                  )),
                )}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setDialog({ event: null })}
                    className="futura-medium mt-10 flex min-h-32 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-white/20 text-[15px] text-soft-ivory/85 transition-colors hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]"
                  >
                    <span aria-hidden="true" className="text-[20px] leading-none">+</span> Something missing? Add an event.
                  </button>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {notice && (
        <p role="status" className="futura-medium pointer-events-none fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full border border-white/20 bg-[#35101f] px-5 py-2 text-[13px] text-soft-ivory shadow-xl">
          {notice}
        </p>
      )}

      {dialog && data && (
        <TimelineEventDialog
          treeId={treeId}
          event={dialog.event}
          people={people}
          rels={data.rels}
          onSaved={afterEdit}
          onClose={(message) => {
            setDialog(null);
            if (message) setNotice(message);
          }}
        />
      )}
    </section>
  );
}

function AddEventButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="futura-medium rounded-full border border-white/25 px-4 py-1.5 text-[13px] text-soft-ivory transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]"
    >
      + Add event
    </button>
  );
}

function EmptyState({ title, body, action }: { title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="mx-auto my-12 max-w-md rounded-2xl border border-dashed border-white/20 px-6 py-12 text-center">
      <p className="futura-medium text-[18px]">{title}</p>
      <p className="futura-light mt-2 text-[14px] text-soft-ivory/65">{body}</p>
      {action}
    </div>
  );
}

function TimelineSkeleton() {
  return (
    <div role="status" aria-label="Loading the timeline" className="animate-pulse px-6 pt-10 max-sm:px-4 md:px-12">
      <div className="h-3 w-40 rounded bg-white/10" />
      <div className="mt-4 h-10 w-[min(420px,80%)] rounded bg-white/10" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="mt-12 flex items-center gap-8 border-t border-white/10 pt-10">
          <div className="h-24 w-[min(260px,40%)] rounded-2xl bg-white/10" />
          <div className="h-6 flex-1 rounded bg-white/10" />
        </div>
      ))}
      <span className="sr-only">Loading the timeline…</span>
    </div>
  );
}
