"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import TimelineEventDialog from "@/app/components/timeline/TimelineEventDialog";
import { formatDate, yearOf } from "@/lib/tree/profile-utils";
import { deleteCustomEvent } from "@/lib/tree/timeline-event-api";
import type { TimelineCategory, TimelineEventDto } from "@/lib/tree/timeline-events";
import { ProfileError, sectionTitle, type TabContext } from "./shared";

type TimelineEvent = TimelineEventDto;
const CATEGORIES: Array<{ value: TimelineCategory; label: string }> = [
  { value: "MILESTONE", label: "Life event" }, { value: "BIRTH", label: "Birth" }, { value: "MARRIAGE", label: "Marriage" },
  { value: "MIGRATION", label: "Migration" }, { value: "EDUCATION", label: "Education" }, { value: "CAREER", label: "Career" },
  { value: "LOSS", label: "Loss" }, { value: "OTHER", label: "Other" },
];
/**
 * Loaded timelines by person, so flipping between tabs or people does not refetch.
 * Entries expire after a minute and are replaced after every save or delete here.
 */
const CACHE_MS = 60_000;
const timelineCache = new Map<string, { at: number; events: TimelineEvent[]; canEdit: boolean }>();

export function invalidateTimeline(treeId: string, nodeId: string) {
  for (const key of timelineCache.keys()) {
    if (key.startsWith(`${treeId}:${nodeId}:`)) timelineCache.delete(key);
  }
}

export default function TimelineTab({ treeId, node, model, rels, profile, onRetryProfile, onTreeChanged, readOnly }: TabContext) {
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [allowed, setCanEdit] = useState(false);
  const canEdit = !readOnly && allowed;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  // null = closed; { event: null } = add; { event } = edit a custom event or correct a derived one.
  const [dialog, setDialog] = useState<{ event: TimelineEvent | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unsupported, setUnsupported] = useState(false);
  const requestId = useRef(0);

  const nodeId = node?.id ?? null;
  // What the derived events (birth, death, marriage) are built from: when it changes the cache is stale.
  const marriageDate = profile?.status === "ready" ? profile.profile?.marriageDate ?? "" : "";
  const relSig = rels.filter((r) => r.startDate && (r.sourceNodeId === nodeId || r.targetNodeId === nodeId)).map((r) => `${r.id}:${r.type}:${r.status ?? ""}:${r.startDate}`).join("|");
  const cacheKey = `${treeId}:${nodeId}:${node?.updatedAt ?? ""}:${node?.birthDate ?? ""}:${node?.deathDate ?? ""}:${marriageDate}:${relSig}`;

  const load = useCallback(async (force = false) => {
    if (!nodeId) { setEvents([]); setLoading(false); return; }
    const hit = force ? undefined : timelineCache.get(cacheKey);
    if (hit && Date.now() - hit.at < CACHE_MS) {
      setEvents(hit.events); setCanEdit(hit.canEdit); setLoadError(null); setUnsupported(false); setLoading(false);
      return;
    }
    const id = ++requestId.current; // ignore answers that arrive after the person (or tab) changed
    setLoading(true); setLoadError(null);
    try {
      const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(nodeId)}/timeline`, { credentials: "same-origin" });
      const json = await response.json().catch(() => null);
      if (id !== requestId.current) return;
      if (response.status === 400) { setUnsupported(true); setEvents([]); setCanEdit(false); return; } // not a family tree
      if (!response.ok) throw new Error(json?.message ?? "Couldn't load this timeline.");
      // Events without a usable date cannot be placed on the line.
      const list = ((json?.data?.events ?? []) as TimelineEvent[]).filter((e) => yearOf(e.eventDate));
      const editable = Boolean(json?.data?.viewer?.canEdit);
      timelineCache.set(cacheKey, { at: Date.now(), events: list, canEdit: editable });
      setUnsupported(false); setEvents(list); setCanEdit(editable);
    } catch (e) {
      if (id === requestId.current) setLoadError(e instanceof Error ? e.message : "Couldn't load this timeline.");
    } finally { if (id === requestId.current) setLoading(false); }
  }, [treeId, nodeId, cacheKey]);
  useEffect(() => { void load(); return () => { requestId.current += 1; }; }, [load]);
  // The dialog belongs to one person: never carry it over to another.
  useEffect(() => { setDialog(null); setNotice(null); }, [nodeId]);

  const openCreate = () => { setNotice(null); setDialog({ event: null }); };
  const openEdit = (event: TimelineEvent) => { setNotice(null); setDialog({ event }); };
  // Something was saved: reload this timeline, and tell the tree so the panel and the
  // other tabs read the corrected birth/death dates, relationship or marriage date too.
  const saved = () => {
    const corrected = dialog?.event;
    if (corrected?.isDerived) {
      onTreeChanged();
      if (corrected.source === "MARRIAGE" && !corrected.sourceRelationshipId) onRetryProfile();
    }
    return load(true);
  };
  const remove = async (event: TimelineEvent) => {
    if (!node || !window.confirm(`Delete “${event.title}” from this timeline?`)) return;
    try {
      await deleteCustomEvent(treeId, event, node.id);
      setNotice("Event deleted.");
      await load(true);
    } catch (e) { setLoadError(e instanceof Error ? e.message : "Couldn't delete this event."); }
  };

  if (profile?.status === "error") return <ProfileError message={profile.message} onRetry={onRetryProfile} />;

  return (
    <div className="space-y-5">
      {notice && <p role="status" className="futura-light text-sm text-[#e7b5c7]">{notice}</p>}
      {loadError && <div role="alert" className="rounded-xl border border-red-300/25 bg-red-950/20 p-3 text-sm text-red-100">{loadError}<button type="button" onClick={() => void load(true)} className="ml-3 underline">Retry</button></div>}
      {unsupported ? <p className="futura-light rounded-2xl border border-dashed border-white/15 px-5 py-8 text-center text-sm text-soft-ivory/60">Timelines are available for family trees.</p> : loading ? <p className="futura-light rounded-2xl border border-white/10 px-5 py-8 text-center text-sm text-soft-ivory/60">Loading timeline…</p> : events.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 px-5 py-8 text-center">
          <p className="futura-light text-[15px] text-soft-ivory/65">No moments on the timeline yet.</p>
          {canEdit && <button type="button" onClick={openCreate} className="futura-medium mt-4 rounded-full border border-white/20 px-5 py-2 text-sm transition hover:bg-white/10">+ Add an event</button>}
        </div>
      ) : (
        <ol className="relative ml-[3.25rem] border-l border-white/15">
          {events.map((event) => (
            <li key={event.id} className="relative pb-8 pl-6 last:pb-0">
              <span className="futura-medium absolute -left-[3.25rem] top-0 w-11 text-right text-[14px] text-soft-ivory/70">{yearOf(event.eventDate)}</span>
              <span aria-hidden className={`absolute -left-[5px] top-[7px] h-2.5 w-2.5 rounded-full ${event.isDerived ? "bg-soft-ivory/50" : "bg-[#b4506f]"}`} />
              <p className={sectionTitle}>{event.isDerived ? event.source === "MARRIAGE" ? "Life event · Marriage" : event.source === "BIRTH" ? "Life event · Birth" : event.source === "DEATH" ? "Life event · Loss" : "Life event" : `${CATEGORIES.find((c) => c.value === event.category)?.label ?? "Life event"}${event.storyId ? " · Linked script" : ""}`}</p>
              <p className="futura-medium mt-1 text-[18px] text-soft-ivory">{event.title}</p>
              {event.description && <p className="futura-light mt-1 text-[14px] leading-relaxed text-soft-ivory/65">{event.description}</p>}
              {(event.location || event.destination) && <p className="futura-medium mt-1 text-[12px] uppercase tracking-[0.12em] text-soft-ivory/45">{event.location ?? ""}{event.destination ? ` → ${event.destination}` : ""}</p>}
              {event.datePrecision !== "YEAR" && <p className="futura-light mt-1 text-[13px] text-soft-ivory/50">{formatDate(event.eventDate, event.datePrecision)}</p>}
              {event.media?.length > 0 && <div className="mt-3 flex flex-wrap gap-2">{event.media.map((media) => <img key={media.id} src={media.fileUrl} alt={media.caption || event.title} loading="lazy" className="max-h-36 max-w-full rounded-xl object-cover" />)}</div>}
              {canEdit && <div className="mt-3 flex gap-3 text-xs text-soft-ivory/55">{event.isDerived ? <button type="button" onClick={() => openEdit(event)} className="underline underline-offset-4 hover:text-white">Correct this date</button> : <><button type="button" onClick={() => openEdit(event)} className="underline underline-offset-4 hover:text-white">Edit</button><button type="button" onClick={() => void remove(event)} className="underline underline-offset-4 hover:text-white">Delete</button></>}</div>}
            </li>
          ))}
        </ol>
      )}
      {canEdit && !unsupported && events.length > 0 && <button type="button" onClick={openCreate} className="futura-medium ml-[3.25rem] rounded-full border border-white/20 px-5 py-2 text-sm text-soft-ivory/85 transition hover:bg-white/10">+ Add an event</button>}

      {dialog && node && (
        <TimelineEventDialog
          treeId={treeId}
          event={dialog.event}
          people={model.people}
          lockedPersonId={node.id}
          rels={rels}
          onSaved={saved}
          onClose={(message) => { setDialog(null); if (message) setNotice(message); }}
        />
      )}
    </div>
  );
}
