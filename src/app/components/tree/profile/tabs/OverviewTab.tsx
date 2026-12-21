"use client";

import { useState, type FormEvent } from "react";

import { formatDate, formatDay, fullName } from "@/lib/tree/profile-utils";
import {
  ProfileError,
  ProfileIconButton,
  type OverviewField,
  type TabContext,
} from "./shared";

const NOT_ADDED = "Not added";

function dateInput(iso?: string | null) {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export default function OverviewTab({
  person,
  node,
  profile,
  readOnly,
  onRetryProfile,
  onSaveOverviewField,
}: TabContext) {
  const [editingField, setEditingField] = useState<OverviewField | null>(null);
  const [editValue, setEditValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const loading = profile?.status === "loading";
  const p = profile?.status === "ready" ? profile.profile : null;
  const name = node ? fullName(node) || person.name : person.name;
  const updated = formatDay(node?.updatedAt);
  const isDeceased =
    node?.isLiving === false || (node?.isLiving == null && Boolean(node?.deathDate));

  const beginEdit = (field: OverviewField, value: string) => {
    setEditingField(field);
    setEditValue(value);
    setEditError(null);
  };

  const saveField = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingField) return;

    setSaving(true);
    setEditError(null);
    try {
      await onSaveOverviewField(editingField, editValue);
      setEditingField(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : "Could not save this field.");
    } finally {
      setSaving(false);
    }
  };

  const renderField = (
    field: OverviewField,
    label: string,
    value: string,
    display: string,
    options: { muted?: boolean; date?: boolean; multiline?: boolean } = {},
  ) => {
    const editing = editingField === field;
    const muted = options.muted ?? !value;

    return (
      <div key={field} className="border-b border-white/10 py-4 first:pt-0">
        <div className="flex items-center justify-between gap-2">
          <dt className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">
            {label}
          </dt>
          {node && !readOnly && !editing && (
            <ProfileIconButton
              label={`Edit ${label.toLowerCase()}`}
              onClick={() => beginEdit(field, value)}
            />
          )}
        </div>
        <dd className={`mt-1.5 text-[18px] ${muted ? "futura-light italic text-soft-ivory/45" : "futura-medium"}`}>
          {editing ? (
            <form onSubmit={saveField} className="flex items-start gap-2">
              {options.multiline ? (
                <textarea
                  autoFocus
                  value={editValue}
                  onChange={(event) => setEditValue(event.target.value)}
                  rows={3}
                  aria-label={label}
                  className="min-w-0 flex-1 resize-y rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-[15px] text-soft-ivory outline-none focus:border-[#b4506f]"
                />
              ) : (
                <input
                  autoFocus
                  type={options.date ? "date" : "text"}
                  value={editValue}
                  onChange={(event) => setEditValue(event.target.value)}
                  aria-label={label}
                  required={field === "fullName"}
                  className="min-w-0 flex-1 rounded-lg border border-white/20 bg-white/5 px-3 py-2 text-[15px] text-soft-ivory outline-none focus:border-[#b4506f]"
                />
              )}
              <button
                type="submit"
                aria-label={`Save ${label.toLowerCase()}`}
                title="Save"
                disabled={saving || (field === "fullName" && !editValue.trim())}
                className="grid size-9 shrink-0 place-items-center rounded-full bg-[#7b294d] text-white transition-colors hover:bg-[#96375e] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
                  <path d="m5 12 4 4L19 6" />
                </svg>
              </button>
              <button
                type="button"
                aria-label={`Cancel editing ${label.toLowerCase()}`}
                title="Cancel"
                disabled={saving}
                onClick={() => {
                  setEditingField(null);
                  setEditError(null);
                }}
                className="grid size-9 shrink-0 place-items-center rounded-full border border-white/20 text-soft-ivory/70 transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="size-4">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </form>
          ) : (
            <span className={field === "bio" ? "futura-light block whitespace-pre-line text-[16px] leading-relaxed text-soft-ivory/85" : ""}>
              {display || NOT_ADDED}
            </span>
          )}
          {editing && editError && (
            <p role="alert" className="mt-2 text-[13px] text-[#f0a3b8]">{editError}</p>
          )}
        </dd>
      </div>
    );
  };

  return (
    <div>
      {profile?.status === "error" && (
        <div className="mb-5">
          <ProfileError message={profile.message} onRetry={onRetryProfile} />
        </div>
      )}

      <dl>
        {renderField("fullName", "Full name", name, name)}
        {renderField("nickname", "Known as", node?.nickname ?? "", node?.nickname ?? "")}
        {renderField("maidenName", "Maiden name", node?.maidenName ?? "", node?.maidenName ?? "")}
        {renderField(
          "currentLocation",
          "Current location",
          p?.currentLocation ?? "",
          p?.currentLocation ?? (loading ? "Loading…" : NOT_ADDED),
          { muted: !p?.currentLocation && !loading },
        )}
        {renderField(
          "birthDate",
          "Date of birth",
          dateInput(node?.birthDate),
          formatDate(node?.birthDate) ?? "",
          { date: true },
        )}
        {renderField("birthPlace", "Place of birth", node?.birthPlace ?? "", node?.birthPlace ?? "")}
        {isDeceased && renderField(
          "deathDate",
          "Date of passing",
          dateInput(node?.deathDate),
          formatDate(node?.deathDate) ?? "",
          { date: true },
        )}
        {isDeceased && renderField("deathPlace", "Place of passing", node?.deathPlace ?? "", node?.deathPlace ?? "")}
        {renderField(
          "marriageDate",
          "Marriage date",
          dateInput(p?.marriageDate),
          formatDate(p?.marriageDate) ?? "",
          { date: true },
        )}
        {renderField("nativePlace", "Native place", p?.nativePlace ?? "", p?.nativePlace ?? "")}
        {renderField(
          "occupation",
          "Occupation",
          node?.occupation || p?.occupation || "",
          node?.occupation || p?.occupation || "",
        )}
        {renderField("bio", "About", node?.bio ?? "", node?.bio ?? "", { multiline: true })}
      </dl>

      {updated && <p className="futura-light mt-5 text-[13px] italic text-soft-ivory/50">Last updated {updated}</p>}
    </div>
  );
}
