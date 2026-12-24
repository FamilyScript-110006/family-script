"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { FiCheckCircle, FiXCircle } from "react-icons/fi";

import {
  dateInputToIso,
  toDateInputValue,
  type DatePrecision,
} from "@/lib/tree/profile-utils";
import {
  correctDerivedEvent,
  updateMemory,
  derivedEditsPlace,
  saveCustomEvent,
  uploadEventPhoto,
  type StoredEvent,
} from "@/lib/tree/timeline-event-api";
import type {
  TimelineCategory,
  TimelineEventDto,
} from "@/lib/tree/timeline-events";
import type { ApiRelationship } from "@/lib/tree/types";

export type TimelinePerson = { id: string; name: string };

const CATEGORIES: Array<{ value: TimelineCategory; label: string }> = [
  { value: "MILESTONE", label: "Life event" },
  { value: "BIRTH", label: "Birth" },
  { value: "MARRIAGE", label: "Marriage" },
  { value: "MIGRATION", label: "Migration" },
  { value: "EDUCATION", label: "Education" },
  { value: "CAREER", label: "Career" },
  { value: "LOSS", label: "Loss" },
  { value: "OTHER", label: "Other" },
];
const MAX_PHOTOS = 5;

const memoryField =
  "mt-1.5 block h-12 w-full min-w-0 rounded-[10px] border border-[#65223c] bg-[#312029] px-4 text-lg text-[#fff8f4] outline-none placeholder:text-white/45 focus:border-[#dc83a4]";

function MemoryEditor({
  treeId,
  event,
  onSaved,
  onClose,
}: {
  treeId: string;
  event: TimelineEventDto;
  onSaved: () => void | Promise<void>;
  onClose: (message?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const parts = toDateInputValue(event.eventDate, event.datePrecision).split(
    "-",
  );

  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const value = (key: string) => String(data.get(key) ?? "").trim();
    const year = value("Year"),
      month = value("Month"),
      day = value("Date");
    if (day && !month) return setError("Add a month before entering the day.");
    const datePrecision = day ? "DAY" : month ? "MONTH" : "YEAR";
    const eventDate = dateInputToIso(
      [year, month, day].filter(Boolean).join("-"),
      datePrecision,
    );
    if (!eventDate || Number(year) < 1000 || Number(year) > 2100)
      return setError("Enter a valid date with a year between 1000 and 2100.");
    if (!value("title")) return setError("Enter an event title.");
    setBusy(true);
    setError("");
    try {
      await updateMemory(treeId, event, {
        eventDate,
        datePrecision,
        category: value("category") as TimelineCategory,
        title: value("title"),
        description: value("description"),
      });
      await onSaved();
      onClose("Changes saved.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn’t save this memory.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Edit memory"
      onKeyDown={(e) => {
        if (e.key === "Escape") e.stopPropagation();
      }}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className="fixed inset-0 m-auto max-h-[92dvh] w-[min(460px,94vw)] overflow-y-auto rounded-2xl border border-white/10 bg-[#1e0d16] text-[#d3c4cb] shadow-2xl backdrop:bg-black/65"
    >
      <form
        onSubmit={submit}
        className="futura-light space-y-2.5 p-5 text-base sm:p-6"
      >
        <div className="grid grid-cols-3 gap-3 sm:gap-5">
          {["Year", "Month", "Date"].map((label, i) => (
            <label key={label} className="min-w-0">
              {label}
              <input
                name={label}
                inputMode="numeric"
                required={i === 0}
                placeholder="Add"
                pattern={i === 0 ? "[0-9]{4}" : "[0-9]{1,2}"}
                maxLength={i === 0 ? 4 : 2}
                defaultValue={parts[i] ?? ""}
                className={memoryField}
              />
            </label>
          ))}
        </div>
        <label className="block">
          Event Type
          <select
            name="category"
            defaultValue={event.category}
            className={`${memoryField} uppercase`}
          >
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          Event Title
          <input
            required
            maxLength={255}
            name="title"
            defaultValue={event.title}
            className={memoryField}
          />
        </label>
        <label className="block">
          Event Description
          <textarea
            rows={1}
            maxLength={10000}
            name="description"
            defaultValue={event.description ?? ""}
            className={`${memoryField} min-h-12 resize-y py-3 text-base`}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-200">
            {error}
          </p>
        )}
        <div className="futura-medium flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => onClose()}
            className="flex items-center gap-2 py-3 text-white/65 hover:text-white"
          >
            Cancel <FiXCircle aria-hidden size={21} />
          </button>
          <button
            type="submit"
            disabled={busy}
            className="flex items-center gap-2 rounded-full bg-[#580627] px-4 py-3 text-white hover:bg-[#771139] disabled:opacity-60 sm:px-6"
          >
            {busy ? "Saving…" : "Save changes"}{" "}
            <FiCheckCircle aria-hidden size={21} />
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** Where a derived event's date is kept, in words the person will recognise. */
function sourceNote(source: TimelineEventDto["source"], relationshipBacked: boolean): string {
  if (source === "BIRTH") return "This date is kept on the person’s profile. Saving it there updates this moment.";
  if (source === "DEATH") return "This date is kept on the person’s profile. Saving it there updates this moment.";
  if (relationshipBacked) return "This date is kept on the relationship between the two people. Saving it there updates this moment.";
  return "This date is kept on the family profile. Saving it there updates this moment.";
}

const input = "mt-1 w-full rounded-xl border border-white/15 bg-black/15 px-3 py-2 text-soft-ivory outline-none focus:border-[#d98aa8]";
const select = "mt-1 w-full rounded-xl border border-white/15 bg-[#42172a] px-3 py-2 text-soft-ivory";

/**
 * Add / edit dialog shared by the family-wide and the individual timelines.
 *
 * - `event` null: a new custom event.
 * - `event` custom: edit its date, type, title and description.
 * - `event` derived: only its date (and place, for birth/death) can be corrected, and it is
 *   corrected at its source. No custom event is created, so nothing is duplicated.
 *
 * `onSaved` runs whenever something changed (reload the data; the dialog waits for it so the
 * list is already up to date when the dialog goes away); `onClose` runs when the
 * dialog should go away, with an optional note to show.
 */
export default function TimelineEventDialog({
  treeId,
  event,
  people,
  lockedPersonId,
  rels,
  onSaved,
  onClose,
}: {
  treeId: string;
  event: TimelineEventDto | null;
  people: TimelinePerson[];
  /** The person whose timeline this is: always takes part, so cannot be unticked. */
  lockedPersonId?: string;
  rels?: ApiRelationship[];
  onSaved: () => void | Promise<void>;
  onClose: (message?: string) => void;
}) {
  if (event && !event.isDerived) {
    return <MemoryEditor key={event.id} treeId={treeId} event={event} onSaved={onSaved} onClose={onClose} />;
  }

  return <EventForm {...{treeId,event,people,lockedPersonId,rels,onSaved,onClose}} />;
}

function EventForm({treeId,event,people,lockedPersonId,rels,onSaved,onClose}: Parameters<typeof TimelineEventDialog>[0]) {
  const derived = Boolean(event?.isDerived);
  const [title, setTitle] = useState(event?.title ?? "");
  const [description, setDescription] = useState(event?.description ?? "");
  const [category, setCategory] = useState<TimelineCategory>(event?.category ?? "MILESTONE");
  const [precision, setPrecision] = useState<DatePrecision>(event?.datePrecision ?? "YEAR");
  const [date, setDate] = useState(event ? toDateInputValue(event.eventDate, event.datePrecision) : "");
  const [location, setLocation] = useState(event?.location ?? "");
  const [destination, setDestination] = useState(event?.destination ?? "");
  const [ids, setIds] = useState<string[]>(() => {
    const start = event && !derived ? event.participants.map((p) => p.id) : [];
    return lockedPersonId && !start.includes(lockedPersonId) ? [lockedPersonId, ...start] : start;
  });
  const [filter, setFilter] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Set once the event exists, so a retry updates it instead of creating a second one.
  const saved = useRef<StoredEvent | null>(null);
  const [savedWithoutPhoto, setSavedWithoutPhoto] = useState(false);
  const editing = Boolean(event) || savedWithoutPhoto;

  const close = () => {
    if (busy) return;
    onClose(savedWithoutPhoto ? (event ? "Changes saved, without the photograph." : "Event added, without its photograph.") : undefined);
  };
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const visiblePeople = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return [...people].sort((a, b) => a.name.localeCompare(b.name)).filter((p) => !q || p.name.toLowerCase().includes(q) || ids.includes(p.id));
  }, [people, filter, ids]);

  const toggle = (id: string) => setIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const eventDate = dateInputToIso(date, precision);
    if (!eventDate) { setError("Enter a valid date."); return; }
    setBusy(true); setError(null);
    try {
      if (derived && event) {
        await correctDerivedEvent(treeId, event, { eventDate, location }, rels);
        await onSaved(); onClose("Date corrected.");
        return;
      }
      const stored = saved.current ?? (event ? { id: event.id, participantIds: event.participants.map((p) => p.id) } : null);
      const { eventId, anchorId } = await saveCustomEvent(treeId, stored, { title, description, category, eventDate, datePrecision: precision, location, destination, participantIds: ids });
      saved.current = { id: eventId, participantIds: ids };

      const pending = [...photos];
      let uploadError: string | null = null;
      while (pending.length > 0) {
        try { await uploadEventPhoto(treeId, anchorId, eventId, pending[0]); pending.shift(); }
        catch (err) { uploadError = err instanceof Error ? err.message : "The upload failed."; break; }
      }
      await onSaved();
      if (uploadError) {
        // The event itself is saved. Keep the dialog open so the photograph can be retried.
        setPhotos(pending); setSavedWithoutPhoto(true);
        setError(`${editing ? "Changes saved" : "Event added"}, but a photograph couldn’t be uploaded. ${uploadError} Press Save changes to retry, or close this window to keep the event without it.`);
        return;
      }
      onClose(event || savedWithoutPhoto ? "Event updated." : "Event added.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn’t save this event.");
    } finally { setBusy(false); }
  };

  const heading = derived ? "Correct this date" : editing ? "Edit this moment" : "Add a moment";
  const submitLabel = busy ? "Saving…" : derived ? "Save correction" : editing ? "Save changes" : "Add event";
  const dateLabel = precision === "YEAR" ? "Year" : precision === "MONTH" ? "Month" : "Date";
  const showPlace = derived ? derivedEditsPlace(event!) : true;

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/65 p-4" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={heading} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-white/15 bg-[#35101f] p-5 text-soft-ivory shadow-2xl">
        <div className="mb-5 flex items-center justify-between">
          <h3 className="futura-medium text-xl">{heading}</h3>
          <button type="button" onClick={close} aria-label="Close" className="rounded-full px-3 py-1 text-xl text-soft-ivory/65 hover:bg-white/10">×</button>
        </div>

        <div className="space-y-3">
          {derived ? (
            <p className="text-sm text-soft-ivory/75"><span className="futura-medium block text-[16px] text-soft-ivory">{event!.title}</span><span className="mt-1 block text-soft-ivory/60">{sourceNote(event!.source, Boolean(event!.sourceRelationshipId))}</span></p>
          ) : (
            <>
              <label className="block text-sm text-soft-ivory/75">Event title<input required autoFocus maxLength={255} value={title} onChange={(e) => setTitle(e.target.value)} className={input} placeholder="e.g. Moved to Calicut" /></label>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm text-soft-ivory/75">Category<select value={category} onChange={(e) => setCategory(e.target.value as TimelineCategory)} className={select}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
                <label className="block text-sm text-soft-ivory/75">Date precision<select value={precision} onChange={(e) => { setPrecision(e.target.value as DatePrecision); setDate(""); }} className={select}><option value="YEAR">Year only</option><option value="MONTH">Month and year</option><option value="DAY">Exact date</option></select></label>
              </div>
            </>
          )}
          {derived && (
            <label className="block text-sm text-soft-ivory/75">Date precision<select value={precision} onChange={(e) => { setPrecision(e.target.value as DatePrecision); setDate(""); }} className={select}><option value="YEAR">Year only</option><option value="MONTH">Month and year</option><option value="DAY">Exact date</option></select></label>
          )}
          <label className="block text-sm text-soft-ivory/75">{dateLabel}<input required type={precision === "YEAR" ? "number" : precision === "MONTH" ? "month" : "date"} min={precision === "YEAR" ? "1000" : undefined} max={precision === "YEAR" ? "2100" : undefined} value={date} onChange={(e) => setDate(e.target.value)} className={`${input} [color-scheme:dark]`} /></label>

          {!derived && <label className="block text-sm text-soft-ivory/75">Description<textarea rows={3} maxLength={10000} value={description} onChange={(e) => setDescription(e.target.value)} className={`${input} resize-y`} placeholder="What happened? Add the details your family remembers…" /></label>}

          {showPlace && (derived ? (
            <label className="block text-sm text-soft-ivory/75">Place<input maxLength={255} value={location} onChange={(e) => setLocation(e.target.value)} className={input} /></label>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm text-soft-ivory/75">From / location<input maxLength={255} value={location} onChange={(e) => setLocation(e.target.value)} className={input} /></label>
              <label className="block text-sm text-soft-ivory/75">To / destination<input maxLength={255} value={destination} onChange={(e) => setDestination(e.target.value)} className={input} /></label>
            </div>
          ))}

          {!derived && (
            <>
              <fieldset className="text-sm text-soft-ivory/75">
                <legend>Who was there <span className="text-soft-ivory/40">({ids.length} selected)</span></legend>
                <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search the family" aria-label="Search people" className={input} />
                <ul className="mt-2 max-h-36 space-y-0.5 overflow-y-auto rounded-xl border border-white/10 p-1">
                  {visiblePeople.map((p) => (
                    <li key={p.id}>
                      <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-white/5">
                        <input type="checkbox" checked={ids.includes(p.id)} disabled={p.id === lockedPersonId} onChange={() => toggle(p.id)} className="accent-[#b4506f]" />
                        <span className="text-soft-ivory">{p.name}</span>
                      </label>
                    </li>
                  ))}
                  {visiblePeople.length === 0 && <li className="px-2 py-1.5 text-soft-ivory/50">No one matches.</li>}
                </ul>
              </fieldset>

              <div className="text-sm text-soft-ivory/75">
                <label>Photographs <span className="text-soft-ivory/40">(JPG, PNG or WebP · up to 5 MB each)</span>
                  <input type="file" multiple accept="image/jpeg,image/png,image/webp" onChange={(e) => { const picked = Array.from(e.target.files ?? []); e.target.value = ""; setPhotos((cur) => [...cur, ...picked].slice(0, MAX_PHOTOS)); }} className="mt-2 block w-full text-xs text-soft-ivory/70 file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-4 file:py-2 file:text-soft-ivory" />
                </label>
                {photos.length > 0 && (
                  <ul className="mt-2 space-y-1 text-xs">
                    {photos.map((f, i) => (
                      <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-3 py-1.5"><span className="truncate">{f.name}</span><button type="button" aria-label={`Remove ${f.name}`} onClick={() => setPhotos((cur) => cur.filter((_, j) => j !== i))} className="shrink-0 text-soft-ivory/60 hover:text-white">×</button></li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          )}
        </div>

        {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}
        <div className="mt-5 flex items-center justify-end gap-2">
          <div className="flex gap-2">
            <button type="button" onClick={close} disabled={busy} className="rounded-full px-4 py-2 text-sm text-soft-ivory/70 hover:bg-white/10">Cancel</button>
            <button disabled={busy || (!derived && ids.length === 0)} type="submit" className="rounded-full bg-[#700d38] px-5 py-2 text-sm text-white transition hover:bg-[#861648] disabled:opacity-50">{submitLabel}</button>
          </div>
        </div>
      </form>
    </div>
  );
}
