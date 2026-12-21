"use client";

import { useEffect, useMemo, useState } from "react";
import type { ApiRelationship } from "@/lib/tree/types";
import type { Person, TreeModel } from "@/lib/tree/layout";

type DerivedRelationship = { nodeId: string; label: string; viaMarriage: boolean };

type Props = {
  treeId: string;
  person: Person;
  model: TreeModel;
  rels: ApiRelationship[];
  onChanged: () => void;
  supportsDerivedRelationships: boolean;
  readOnly: boolean;
};

const TYPES = [
  { value: "PARENT", label: "Parent" },
  { value: "CHILD", label: "Child" },
  { value: "SPOUSE", label: "Spouse" },
  { value: "PARTNER", label: "Partner" },
  { value: "SIBLING", label: "Sibling" },
  { value: "GUARDIAN", label: "Guardian" },
  { value: "OTHER", label: "Other" },
] as const;

async function request(url: string, method: string, body?: unknown) {
  const response = await fetch(url, {
    method,
    credentials: "same-origin",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.message ?? "The relationship could not be saved.");
  return json?.data ?? null;
}

function relationshipLabel(type: string, label?: string | null) {
  if (type === "PARENT") return "Parent / child";
  if (type === "SPOUSE") return "Spouse";
  if (type === "PARTNER") return "Partner";
  if (type === "SIBLING") return "Sibling";
  if (type === "GUARDIAN") return "Guardian";
  if (type === "OTHER") return label || "Other connection";
  return type.toLowerCase();
}

function isDerivedRelationship(value: unknown): value is DerivedRelationship {
  if (!value || typeof value !== "object") return false;
  const relationship = value as Record<string, unknown>;
  return (
    typeof relationship.nodeId === "string" &&
    typeof relationship.label === "string" &&
    typeof relationship.viaMarriage === "boolean"
  );
}

export default function ConnectionsTab({
  treeId,
  person,
  model,
  rels,
  onChanged, readOnly,
  supportsDerivedRelationships,
}: Props) {
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [targetId, setTargetId] = useState("");
  const [type, setType] = useState<string>("CHILD");
  const [direction, setDirection] = useState<"target-parent" | "target-child">("target-parent");
  const [label, setLabel] = useState("");
  const [notes, setNotes] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [discovery, setDiscovery] = useState<{
    key: string;
    relationships: DerivedRelationship[];
    error: string | null;
  } | null>(null);
  const people = useMemo(() => model.people.filter((p) => p.id !== person.id), [model.people, person.id]);
  const activeIds = new Set(model.people.map((p) => p.id));
  const otherId = (r: ApiRelationship) => r.sourceNodeId === person.id ? r.targetNodeId : r.sourceNodeId;
  const related = rels.filter(
    (r) =>
      (r.sourceNodeId === person.id || r.targetNodeId === person.id) &&
      activeIds.has(otherId(r)),
  );
  const discoveryKey = `${treeId}:${person.id}`;
  const hasCurrentDiscovery = discovery?.key === discoveryKey;
  const discovered = hasCurrentDiscovery ? discovery.relationships : [];
  const directIds = new Set(related.map(otherId));
  const inferred = discovered.filter(
    (relationship) =>
      relationship.nodeId !== person.id &&
      activeIds.has(relationship.nodeId) &&
      !directIds.has(relationship.nodeId),
  );
  const discoveryLoading = supportsDerivedRelationships && !hasCurrentDiscovery;
  const discoveryError = hasCurrentDiscovery ? discovery.error : null;

  useEffect(() => {
    if (!supportsDerivedRelationships) return;
    let active = true;

    const loadDiscoveredRelationships = async () => {
      try {
        const response = await fetch(
          `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(person.id)}/derived-relationships`,
          { credentials: "same-origin" },
        );
        const json = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(json?.message ?? "Could not discover this person's relationships.");
        }

        const relationships = json?.data?.relationships;
        const validRelationships = Array.isArray(relationships)
          ? relationships.filter(isDerivedRelationship)
          : null;
        if (!validRelationships || validRelationships.length !== relationships.length) {
          throw new Error("The discovered relationships response was invalid.");
        }

        if (active) {
          setDiscovery({ key: discoveryKey, relationships: validRelationships, error: null });
        }
      } catch (discoveryFailure) {
        if (active) {
          setDiscovery({
            key: discoveryKey,
            relationships: [],
            error:
              discoveryFailure instanceof Error
                ? discoveryFailure.message
                : "Could not discover this person's relationships.",
          });
        }
      }
    };

    void loadDiscoveredRelationships();
    return () => {
      active = false;
    };
  }, [discoveryKey, person.id, rels, model.people, supportsDerivedRelationships, treeId]);

  const personName = (id: string) => model.people.find((p) => p.id === id)?.name ?? "Unknown person";
  const describe = (r: ApiRelationship) => {
    if (r.type === "PARENT") {
      return r.sourceNodeId === person.id
        ? `${person.name} is parent of ${personName(r.targetNodeId)}`
        : `${personName(r.sourceNodeId)} is parent of ${person.name}`;
    }
    if (r.type === "GUARDIAN") {
      return r.sourceNodeId === person.id
        ? `${person.name} is guardian of ${personName(r.targetNodeId)}`
        : `${personName(r.sourceNodeId)} is guardian of ${person.name}`;
    }
    return `${relationshipLabel(r.type, r.label)} · ${personName(otherId(r))}`;
  };

  const resetForm = () => {
    setAdding(false); setEditing(null); setTargetId(""); setType("CHILD");
    setDirection("target-parent"); setLabel(""); setNotes(""); setStartDate("");
    setEndDate(""); setError(null);
  };

  const addRelationship = async () => {
    if (!targetId || targetId === person.id) {
      return setError("Choose another person.");
    }

    const sourceNodeId = type === "PARENT"
      ? person.id
      : type === "CHILD" || (type === "GUARDIAN" && direction === "target-parent")
        ? targetId
        : person.id;
    const targetNodeId = type === "PARENT"
      ? targetId
      : type === "CHILD"
        ? person.id
        : type === "GUARDIAN" && direction === "target-parent"
          ? person.id
          : targetId;
    if (type === "OTHER" && !label.trim()) return setError("Add a description for this connection.");
    setBusy(true); setError(null);
    try {
      await request(`/api/trees/${treeId}/relationships`, "POST", {
        sourceNodeId, targetNodeId, type: type === "CHILD" ? "PARENT" : type,
        ...(type === "OTHER" ? { label: label.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}),
      });
      resetForm(); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not add relationship."); }
    finally { setBusy(false); }
  };

  const saveMetadata = async (id: string) => {
    setBusy(true); setError(null);
    try {
      await request(`/api/trees/${treeId}/relationships/${id}`, "PATCH", {
        notes: notes.trim(), ...(startDate ? { startDate } : {}),
        ...(endDate ? { endDate } : {}),
      });
      resetForm(); onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update relationship."); }
    finally { setBusy(false); }
  };

  const remove = async (r: ApiRelationship) => {
    if (!window.confirm(`Remove this ${relationshipLabel(r.type, r.label).toLowerCase()} connection?`)) return;
    setBusy(true); setError(null);
    try {
      await request(`/api/trees/${treeId}/relationships/${r.id}`, "DELETE");
      onChanged();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not remove relationship."); }
    finally { setBusy(false); }
  };

  const beginEdit = (r: ApiRelationship) => {
    setEditing(r.id); setNotes(r.notes ?? "");
    setStartDate(r.startDate ? r.startDate.slice(0, 10) : "");
    setEndDate(r.endDate ? r.endDate.slice(0, 10) : "");
    setError(null);
  };

  const field = "mt-1 w-full rounded-xl border border-white/15 bg-[#28101d] px-3 py-2.5 text-[14px] text-soft-ivory outline-none focus:border-[#c77998]";
  const button = "rounded-full border border-white/20 px-4 py-2 text-[13px] transition-colors hover:bg-white/10 disabled:opacity-50";

  return <section className="space-y-5">
    <div className="flex items-center justify-between gap-3">
      <div>
        <h3 className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">Connections</h3>
        <p className="futura-light mt-1 text-[13px] text-soft-ivory/55">A person can have several relationships at once.</p>
      </div>
      {!readOnly && <button type="button" className={button} onClick={() => { resetForm(); setAdding(true); }}>+ Add relationship</button>}
    </div>

    {related.length === 0 &&
      !adding &&
      (!supportsDerivedRelationships ||
        (!discoveryLoading && !discoveryError && inferred.length === 0)) && (
      <div className="rounded-2xl border border-dashed border-white/15 px-5 py-9 text-center">
      <p className="futura-light text-[17px]">No connections added yet</p>
      <p className="mt-1 text-[13px] text-soft-ivory/55">Add a partner, parent, child, sibling or another connection.</p>
      </div>
    )}

    <div className="space-y-3">
      {related.map((r) => <article key={r.id} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="futura-medium text-[15px]">{describe(r)}</p>
            <p className="mt-1 text-[12px] text-soft-ivory/50">
              {r.type === "PARENT"
                ? r.sourceNodeId === person.id ? "Parent" : "Child"
                : relationshipLabel(r.type, r.label)}
              {r.status ? ` · ${r.status.toLowerCase()}` : ""}
            </p>
          </div>
          {!readOnly && <div className="flex shrink-0 gap-2">
            <button type="button" className={button} onClick={() => beginEdit(r)}>Edit</button>
            <button type="button" className={`${button} text-[#e5a0b4]`} disabled={busy} onClick={() => void remove(r)}>Remove</button>
          </div>}
        </div>
        {editing === r.id && !readOnly && <div className="mt-4 space-y-3 border-t border-white/10 pt-4">
          <p className="text-[12px] text-soft-ivory/60">Edit dates and notes. To change the people or relationship type, remove this connection and add the corrected one.</p>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-[12px] text-soft-ivory/65">Start date<input className={field} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
            <label className="text-[12px] text-soft-ivory/65">End date<input className={field} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
          </div>
          <label className="block text-[12px] text-soft-ivory/65">Notes<textarea className={field} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} /></label>
          <div className="flex gap-2"><button type="button" className={button} disabled={busy} onClick={() => void saveMetadata(r.id)}>Save changes</button><button type="button" className={button} onClick={resetForm}>Cancel</button></div>
        </div>}
      </article>)}
    </div>

    {supportsDerivedRelationships && (
      <section className="space-y-3">
        <div>
          <h4 className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">
            Automatically discovered
          </h4>
          <p className="mt-1 text-[12px] text-soft-ivory/45">
            Inferred from the family connections; these are not saved as direct links.
          </p>
        </div>
        {discoveryLoading && <p className="text-[13px] text-soft-ivory/55">Finding relationships…</p>}
        {discoveryError && <p role="alert" className="text-[13px] text-[#f0a3b8]">{discoveryError}</p>}
        {!discoveryLoading && !discoveryError && inferred.length === 0 && (
          <p className="text-[13px] text-soft-ivory/50">No additional relationships discovered.</p>
        )}
        {inferred.map((relationship) => (
          <article
            key={relationship.nodeId}
            className="rounded-2xl border border-white/10 bg-white/[0.025] p-4"
          >
            <p className="futura-medium text-[15px]">
              {relationship.label} · {personName(relationship.nodeId)}
            </p>
          </article>
        ))}
      </section>
    )}

    {adding && <div className="rounded-2xl border border-[#b4506f]/40 bg-[#5a1b3a]/15 p-4">
      <h4 className="futura-medium text-[16px]">Add a connection</h4>
      <div className="mt-3 space-y-3">
        <label className="block text-[12px] text-soft-ivory/65">Relationship type<select className={field} value={type} onChange={(e) => setType(e.target.value)}>{TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        {type === "PARENT" || type === "CHILD" ? <>
          <label className="block text-[12px] text-soft-ivory/65">{type === "PARENT" ? "Child" : "Parent"}<select className={field} value={targetId} onChange={(e) => setTargetId(e.target.value)}><option value="">Select a {type === "PARENT" ? "child" : "parent"}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <p aria-live="polite" className="text-[12px] text-soft-ivory/55">
            {targetId
              ? type === "PARENT"
                ? `${person.name} is parent of ${personName(targetId)}.`
                : `${personName(targetId)} is parent of ${person.name}.`
              : `Choose the ${type === "PARENT" ? "child" : "parent"} for this connection.`}
          </p>
        </> : <>
          <label className="block text-[12px] text-soft-ivory/65">Person<select className={field} value={targetId} onChange={(e) => setTargetId(e.target.value)}><option value="">Select a person</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          {type === "GUARDIAN" && <label className="block text-[12px] text-soft-ivory/65">Who is the guardian?<select className={field} value={direction} onChange={(e) => setDirection(e.target.value as typeof direction)}><option value="target-parent">{personName(targetId) || "Selected person"} is guardian of {person.name}</option><option value="target-child">{person.name} is guardian of {personName(targetId) || "selected person"}</option></select></label>}
        </>}
        {type === "OTHER" && <label className="block text-[12px] text-soft-ivory/65">Describe the connection<input className={field} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={100} placeholder="e.g. Godparent" /></label>}
        <div className="grid grid-cols-2 gap-3">
          <label className="text-[12px] text-soft-ivory/65">Start date<input className={field} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></label>
          <label className="text-[12px] text-soft-ivory/65">End date<input className={field} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></label>
        </div>
        {error && <p role="alert" className="text-[13px] text-[#f0a3b8]">{error}</p>}
        <div className="flex gap-2"><button type="button" className={button} disabled={busy} onClick={() => void addRelationship()}>{busy ? "Saving…" : "Save connection"}</button><button type="button" className={button} onClick={resetForm}>Cancel</button></div>
      </div>
    </div>}
    {error && !adding && <p role="alert" className="text-[13px] text-[#f0a3b8]">{error}</p>}
  </section>;
}
