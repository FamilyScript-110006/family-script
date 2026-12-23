"use client";

import { useState } from "react";
import type { TreeConnection as Payload } from "@/lib/tree/person-api";
import type { Person } from "@/lib/tree/layout";
import type { ApiRelationship } from "@/lib/tree/types";
import {
  buildRelationshipPayload,
  getRelation,
  parentKinds,
  type ParentKind,
} from "@/lib/tree/relation-map";
import {
  planSiblingParents,
  validateNewEdge,
} from "@/lib/tree/relationship-rules";

const roles = {
  parent: "Parent",
  child: "Child",
  sibling: "Sibling",
  spouse: "Spouse",
  partner: "Partner",
  guardian: "Guardian",
  ward: "Person under guardianship",
  other: "Other",
};
type Role = keyof typeof roles;
type ConnectionPerson = Pick<Person, "id" | "name" | "years">;
type Props = {
  person: ConnectionPerson;
  people: ConnectionPerson[];
  initialPersonId?: string;
  rels: ApiRelationship[];
  busy: boolean;
  onCancel: () => void;
  onSave: (link: Payload) => Promise<void>;
};

const input =
  "mt-1.5 block min-w-0 w-full rounded-xl border border-white/15 bg-[#28101d] px-3 py-2.5 text-sm text-soft-ivory outline-none focus:border-[#d981a0]";
const field = "block min-w-0 text-[13px] text-soft-ivory/80";
const endDates: Record<string, string> = {
  separated: "Separation date",
  divorced: "Divorce date",
  deceased: "Date of passing",
  former: "Relationship ended",
};

export default function AddRelationshipForm({
  person,
  people,
  initialPersonId,
  rels,
  busy,
  onCancel,
  onSave,
}: Props) {
  const [id, setId] = useState(initialPersonId ?? "");
  const [role, setRole] = useState<Role | "">("");
  const [option, setOption] = useState("");
  const [kind, setKind] = useState<ParentKind | "">("");
  const [custom, setCustom] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [error, setError] = useState("");
  const selected = people.find((p) => p.id === id);
  const parent = role === "parent" || role === "child";
  const partner = role === "spouse" || role === "partner";
  const guardian = role === "guardian" || role === "ward";
  const first = role === "parent" || role === "guardian" ? selected : person;
  const second = first === person ? selected : person;

  function changeRole(value: Role | "") {
    setRole(value);
    setOption("");
    setKind("");
    setCustom("");
    setStart("");
    setEnd("");
  }

  const startLabel =
    role === "spouse"
      ? "Marriage date"
      : role === "partner"
        ? "Relationship started"
        : guardian
          ? "Guardianship started"
          : role === "other"
            ? "Start date"
            : kind === "ADOPTIVE"
              ? "Adoption date"
              : kind === "FOSTER"
                ? "Placement date"
                : "";
  const endLabel = partner
    ? endDates[option]
    : guardian
      ? "Guardianship ended"
      : kind === "FOSTER"
        ? "Placement ended"
        : role === "other"
          ? "End date"
          : "";

  function build(): Payload | null {
    if (!selected || !role || !first || !second) return null;
    const pair = { sourceNodeId: first.id, targetNodeId: second.id };
    if (parent)
      return {
        ...pair,
        type: "PARENT",
        parentKind: kind || undefined,
        label: option || undefined,
      };
    if (guardian) return { ...pair, type: "GUARDIAN" };
    if (role === "other")
      return custom.trim()
        ? { ...pair, type: "OTHER", label: custom.trim() }
        : null;
    if (partner && !option) return null;
    return buildRelationshipPayload({
      relation: role === "sibling" ? "sibling" : "partner",
      subOption: option || "unspecified",
      connectedId: person.id,
      newId: selected.id,
    });
  }
  const link = build();
  let issue = link ? validateNewEdge(rels, link) : null;
  if (!issue && link?.type === "SIBLING") {
    try {
      planSiblingParents(
        rels,
        link.sourceNodeId,
        link.targetNodeId,
        [],
        link.label,
      );
    } catch (e) {
      issue =
        e instanceof Error ? e.message : "Check the sibling relationship.";
    }
  }
  if (start && end && end < start)
    issue = "The end date cannot be before the start date.";

  function preview() {
    if (!selected || !first || !second || !link) return "";
    if (parent) {
      const noun = (option || "parent").toLowerCase();
      const title =
        kind === "STEP"
          ? "step" + noun
          : kind
            ? parentKinds[kind].toLowerCase() + " " + noun
            : noun;
      return first.name + " is the " + title + " of " + second.name + ".";
    }
    if (guardian)
      return first.name + " is the guardian of " + second.name + ".";
    if (role === "sibling")
      return (
        selected.name +
        " is the " +
        (link.label || "sibling").toLowerCase() +
        " of " +
        person.name +
        "."
      );
    return person.name + " and " + selected.name + " · " + link.label;
  }

  return (
    <form
      className="rounded-2xl border border-[#b4506f]/40 bg-[#5a1b3a]/15 p-4"
      onChange={() => setError("")}
      onSubmit={async (e) => {
        e.preventDefault();
        if (!link || issue || busy) return;
        const notes = String(
          new FormData(e.currentTarget).get("notes") || "",
        ).trim();
        try {
          await onSave({
            ...link,
            notes: notes || undefined,
            startDate: start || undefined,
            endDate: end || undefined,
            status:
              link.status ??
              (end && (guardian || role === "other") ? "ENDED" : "ACTIVE"),
          });
        } catch (e) {
          setError(
            e instanceof Error ? e.message : "Could not save the connection.",
          );
        }
      }}
    >
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <legend className="text-lg">
          Add a relationship for {person.name}
        </legend>
        <label className={field}>
          Person in this tree
          <select
            className={input}
            required
            value={id}
            onChange={(e) => setId(e.target.value)}
          >
            <option value="">Choose a person</option>
            {[...people]
              .sort((a, b) => a.name.localeCompare(b.name))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                  {p.years ? " · " + p.years : ""}
                </option>
              ))}
          </select>
        </label>
        {!people.length && (
          <p className="text-sm">Add another person to this tree first.</p>
        )}
        <label className={field}>
          {selected
            ? "How is " + selected.name + " related to " + person.name + "?"
            : "Their relationship to " + person.name}
          <select
            className={input}
            required
            value={role}
            onChange={(e) => changeRole(e.target.value as Role | "")}
          >
            <option value="">Choose a relationship</option>
            {Object.entries(roles).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {parent && (
          <div className="grid grid-cols-2 gap-3">
            <label className={field}>
              Parent role
              <select
                className={input}
                value={option}
                onChange={(e) => setOption(e.target.value)}
              >
                <option value="">Parent</option>
                <option>Mother</option>
                <option>Father</option>
              </select>
            </label>
            <label className={field}>
              Parent type
              <select
                className={input}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as ParentKind | "");
                  setStart("");
                  setEnd("");
                }}
              >
                <option value="">Unspecified</option>
                {Object.entries(parentKinds).map(([value, name]) => (
                  <option value={value} key={value}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {(partner || role === "sibling") && (
          <label className={field}>
            {role === "sibling"
              ? "Sibling type"
              : role === "spouse"
                ? "Marriage status"
                : "Partnership status"}
            <select
              required={partner}
              className={input}
              value={option}
              onChange={(e) => {
                setOption(e.target.value);
                setEnd("");
              }}
            >
              {partner && <option value="">Choose a status</option>}
              {getRelation(partner ? "partner" : "sibling")
                .subOptions?.filter(
                  (item) =>
                    !partner ||
                    ["partnered", "engaged", "former"].includes(item.id) ===
                      (role === "partner"),
                )
                .map((item) => (
                  <option
                    key={item.id}
                    value={item.id === "unspecified" ? "" : item.id}
                  >
                    {item.label}
                  </option>
                ))}
            </select>
          </label>
        )}
        {role === "other" && (
          <label className={field}>
            Relationship label
            <input
              required
              maxLength={100}
              className={input}
              value={custom}
              placeholder="e.g. Godparent"
              onChange={(e) => setCustom(e.target.value)}
            />
          </label>
        )}
        {startLabel && (
          <fieldset>
            <legend className="mb-2 text-xs text-soft-ivory/60">
              Dates (optional)
            </legend>
            <div className={endLabel ? "grid grid-cols-2 gap-3" : ""}>
              <label className={field}>
                {startLabel}
                <input
                  className={input}
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              {endLabel && (
                <label className={field}>
                  {endLabel}
                  <input
                    className={input}
                    type="date"
                    min={start || undefined}
                    value={end}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </label>
              )}
            </div>
          </fieldset>
        )}
        <label className={field}>
          Notes (optional)
          <textarea
            className={input}
            rows={2}
            maxLength={1000}
            name="notes"
            placeholder="Add context about this relationship"
          />
        </label>
        {link && (
          <p
            aria-live="polite"
            className="rounded-xl bg-white/5 px-3 py-2.5 text-sm text-[#efadc2]"
          >
            {preview()}
          </p>
        )}
        {(issue || error) && (
          <p role="alert" className="text-sm text-rose-300">
            {issue || error}
          </p>
        )}
        <div className="flex items-center justify-between border-t border-white/10 pt-4">
          <button
            type="button"
            className="text-sm underline underline-offset-4"
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!link || !!issue || busy}
            className="rounded-full bg-[#79153d] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#90204b] disabled:opacity-40"
          >
            {busy ? "Saving…" : "Save relationship"}
          </button>
        </div>
      </fieldset>
    </form>
  );
}
