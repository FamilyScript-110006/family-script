"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { dateInputToIso, formatDate } from "@/lib/tree/profile-utils";
import { saveCustomEvent } from "@/lib/tree/timeline-event-api";
import type { TimelineResponse } from "@/lib/tree/timeline-events";
import { invalidateTimeline } from "./TimelineTab";
import type { TabContext } from "./shared";
import MigrationMap from "./MigrationMap";
import { journeys } from "./journeys";

const field =
  "mt-1 block w-full min-w-0 rounded-lg border border-[#69213b] bg-[#32202a] px-3 py-2.5 text-base text-white outline-none focus:border-[#d67896]";

export default function MigrationTab({
  readOnly,
  treeId,
  node,
  person,
  model,
  profile,
}: TabContext) {
  const [family, setFamily] = useState(false);
  const [data, setData] = useState<TimelineResponse>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const nodeId = node?.id;
  const current =
    profile?.status === "ready" ? profile.profile?.currentLocation : null;

  useEffect(() => {
    if (!nodeId) return;
    const controller = new AbortController();
    const scope = family ? "" : "/nodes/" + encodeURIComponent(nodeId);
    async function load() {
      const res = await fetch(
        `/api/trees/${encodeURIComponent(treeId)}${scope}/timeline`,
        { signal: controller.signal },
      );
      const json = await res.json();
      if (!res.ok)
        throw new Error(json.message || "Unable to load migrations.");
      const result: TimelineResponse = json.data;
      const events = result.events
        .filter((e) => e.category === "MIGRATION")
        .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
      if (!controller.signal.aborted) setData({ ...result, events });
    }
    load().catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [family, nodeId, treeId, revision]);

  const routes = useMemo(
    () =>
      journeys(
        data?.events ?? [],
        family
          ? undefined
          : {
              id: person.id,
              birth: node?.birthPlace,
              current,
              deceased: person.deceased,
            },
        model.people,
      ),
    [
      data,
      family,
      person.id,
      node?.birthPlace,
      current,
      person.deceased,
      model.people,
    ],
  );

  if (!nodeId) return <p>Select a saved person to view migrations.</p>;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!nodeId || saving) return;
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "").trim();
    const location = value("origin"),
      destination = value("destination");
    const datePrecision = value("day")
      ? "DAY"
      : value("month")
        ? "MONTH"
        : "YEAR";
    const eventDate = dateInputToIso(
      [value("year"), value("month"), value("day")].filter(Boolean).join("-"),
      datePrecision,
    );
    if (
      !location ||
      !destination ||
      location.toLowerCase() === destination.toLowerCase()
    )
      return setFormError("Enter two different places.");
    if (!eventDate || Date.parse(eventDate) > Date.now())
      return setFormError("Enter a valid move date up to today.");
    setSaving(true);
    setFormError("");
    try {
      await saveCustomEvent(treeId, null, {
        category: "MIGRATION",
        title: ("Moved to " + destination).slice(0, 255),
        location,
        destination,
        eventDate,
        datePrecision,
        participantIds: [nodeId],
        description: value("description"),
      });
      invalidateTimeline(treeId, nodeId);
      setAdding(false);
      setData(undefined);
      refresh((n) => n + 1);
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Could not save move.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <div className="flex gap-2">
        {["Lived", "Family-wide"].map((label, index) => (
          <button
            type="button"
            key={label}
            disabled={saving}
            aria-pressed={family === !!index}
            className="rounded-full border border-white/15 px-3 py-2 text-xs aria-pressed:border-[#84314e] aria-pressed:bg-[#371a28]"
            onClick={() => {
              if (family !== !!index) {
                setData(undefined);
                setError("");
                setFamily(!!index);
              }
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert">
          {error}{" "}
          <button
            className="underline"
            onClick={() => {
              setError("");
              refresh((n) => n + 1);
            }}
          >
            Retry
          </button>
        </p>
      ) : !data ? (
        <p role="status">Loading migrations…</p>
      ) : (
        <>
          <MigrationMap routes={routes} />
          {!family && routes.length > 0 && (
            <p className="break-words text-white/80">
              {routes[0].places.join(" → ")}
            </p>
          )}
          {!family &&
            !readOnly && data.viewer.canEdit &&
            (!adding ? (
              <button
                type="button"
                className="mx-auto flex items-center gap-3 rounded-full border border-[#892649] px-6 py-2 hover:bg-white/5"
                onClick={() => {
                  setAdding(true);
                  setFormError("");
                }}
              >
                <span aria-hidden className="text-xl">
                  +
                </span>{" "}
                Add Migration Event
              </button>
            ) : (
              <form className="space-y-3 text-white/80" onSubmit={save}>
                <label className="block">
                  Event Type
                  <input
                    readOnly
                    className={field}
                    value="Migration/Relocation"
                  />
                </label>
                <label className="block">
                  From location
                  <input
                    className={field}
                    name="origin"
                    required
                    maxLength={255}
                    defaultValue={
                      data.events.at(-1)?.destination || node?.birthPlace || ""
                    }
                    placeholder="City, country"
                  />
                </label>
                <label className="block">
                  To location
                  <input
                    className={field}
                    name="destination"
                    required
                    maxLength={255}
                    placeholder="City, country"
                  />
                </label>
                <fieldset>
                  <legend>Move date</legend>
                  <div className="grid grid-cols-3 gap-2">
                    <input
                      className={field}
                      name="year"
                      required
                      type="number"
                      min="1"
                      max="9999"
                      aria-label="Year"
                      placeholder="Year"
                    />
                    <input
                      className={field}
                      name="month"
                      type="number"
                      min="1"
                      max="12"
                      aria-label="Month"
                      placeholder="Month"
                    />
                    <input
                      className={field}
                      name="day"
                      type="number"
                      min="1"
                      max="31"
                      aria-label="Day"
                      placeholder="Day"
                    />
                  </div>
                </fieldset>
                <label className="block">
                  Description
                  <textarea
                    className={field}
                    name="description"
                    maxLength={10000}
                    rows={2}
                    placeholder="Write event description"
                  />
                </label>
                {formError && (
                  <p role="alert" className="text-rose-300">
                    {formError}
                  </p>
                )}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setAdding(false)}
                  >
                    Cancel ⊗
                  </button>
                  <button
                    disabled={saving}
                    className="rounded-full bg-[#5c0329] px-5 py-3 font-semibold text-white disabled:opacity-50"
                  >
                    {saving ? "Saving…" : "Save changes ✓"}
                  </button>
                </div>
              </form>
            ))}
          <ol className="divide-y divide-white/10">
            {data.events.map((e) => (
              <li key={e.id} className="break-words py-3">
                <p className="text-xs text-white/60">
                  {formatDate(e.eventDate, e.datePrecision)}{" "}
                  {family && e.participants.map((p) => p.name).join(", ")}
                </p>
                <p className="mt-1 text-base">
                  {[e.location, e.destination].filter(Boolean).join(" → ") ||
                    e.title}
                </p>
                {e.description && (
                  <p className="mt-1 text-white/70">{e.description}</p>
                )}
              </li>
            ))}
          </ol>
          {!data.events.length && (
            <p className="text-center text-white/55">
              No migration events yet.
            </p>
          )}
        </>
      )}
    </div>
  );
}
