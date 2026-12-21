"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type FormEvent } from "react";

import type { Person, TreeModel } from "@/lib/tree/layout";
import { AVATAR_ACCEPT } from "@/lib/storage/image-validation";
import { savePersonAvatar, uploadAvatar, validatePhotoFile } from "@/lib/tree/avatar-upload";
import { initials, nextTabIndex } from "@/lib/tree/profile-utils";
import { BLOOD_GROUPS } from "@/lib/tree/person-api";
import type { ApiNode, ApiRelationship } from "@/lib/tree/types";

import BirthplaceTab from "./tabs/BirthplaceTab";
import ComingSoonTab from "./tabs/ComingSoonTab";
import HealthTab from "./tabs/HealthTab";
import OverviewTab from "./tabs/OverviewTab";
import TimelineTab from "./tabs/TimelineTab";
import ConnectionsTab from "./tabs/ConnectionsTab";
import type { OverviewField, TabContext } from "./tabs/shared";
import type { ProfileState } from "./usePersonProfile";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "timeline", label: "Timeline" },
  { id: "migration", label: "Migration" },
  { id: "health", label: "Health" },
  { id: "birthplace", label: "Birthplace" },
  { id: "scripts", label: "Scripts" },
  { id: "connections", label: "Connections" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const COMING_SOON: Partial<Record<TabId, { title: string; blurb: string }>> = {
  migration: { title: "Migration", blurb: "The places this person has lived, and when they moved." },
  scripts: { title: "Scripts", blurb: "Stories and letters that belong to this person." },
  connections: { title: "Connections", blurb: "Everyone this person is linked to, and how." },
};

const CLOSE_DURATION = 300;

const focusRing =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]";

type Props = {
  treeId: string;
  /** Reload the tree after a new photo was saved, so the panel and the canvas show it. */
  onPhotoChanged: () => void;
  onRelationshipsChanged: () => void;
  onPersonChanged: () => void;
  onDeleted: () => void;
  person: Person;
  node: ApiNode | null;
  model: TreeModel;
  rels: ApiRelationship[];
  supportsDerivedRelationships: boolean;
  /** "You", "Maternal Grandmother", … or null when not known. */
  relationLabel: string | null;
  profile: ProfileState | null;
  onRetryProfile: () => void;
  onClose: () => void;
  onAddRelative: () => void;
  onFocusInTree: () => void;
  /** Turn off the Esc shortcut while another dialog is on top. */
  escapeEnabled: boolean;
  /** Full-screen detail layout instead of the side panel. Same person and tab either way. */
  expanded: boolean;
  onToggleExpanded: () => void;
};

export default function ProfilePanel({
  treeId,
  onPhotoChanged,
  onRelationshipsChanged,
  onPersonChanged,
  onDeleted,
  person,
  node,
  model,
  rels,
  supportsDerivedRelationships,
  relationLabel,
  profile,
  onRetryProfile,
  onClose,
  onAddRelative,
  onFocusInTree,
  escapeEnabled,
  expanded,
  onToggleExpanded,
}: Props) {
  const uid = useId();
  const readOnly = Boolean(node?.isSharedNode || node?.isSharedRoot);
  const panelRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const closeTimer = useRef<number | null>(null);

  // Keep the panel mounted until its exit animation completes.
  const finishClose = useCallback(() => {
    if (!closingRef.current) return;
    closingRef.current = false;
    if (closeTimer.current !== null) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onClose();
      return;
    }
    closingRef.current = true;
    setMenuOpen(false);
    setClosing(true);
    // Fallback if animationend does not fire.
    closeTimer.current = window.setTimeout(finishClose, CLOSE_DURATION + 100);
  }, [finishClose, onClose]);

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
      closingRef.current = false;
    };
  }, []);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [tab, setTab] = useState<TabId>("overview"); // kept when switching person
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    firstName: "",
    middleName: "",
    lastName: "",
    nickname: "",
    birthDate: "",
    birthPlace: "",
    deathDate: "",
    deathPlace: "",
    occupation: "",
    bio: "",
    currentLocation: "",
    marriageDate: "",
    nativePlace: "",
    bloodGroup: "",
    hereditaryDisorders: "",
  });
  const [isDeceased, setIsDeceased] = useState(false);
  // photos that failed to load, so a broken account picture falls back to the uploaded one
  const [failedSrcs, setFailedSrcs] = useState<string[]>([]);

  // changing the person's own (family) photo
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ status: "idle" | "uploading" | "saved" | "error"; percent: number; message: string | null }>({
    status: "idle",
    percent: 0,
    message: null,
  });
  // a new person was selected: forget the last photo result
  useEffect(() => {
    setPhoto({ status: "idle", percent: 0, message: null });
  }, [person.id]);

  useEffect(() => {
    if (!node) return;
    const dateInput = (value: string | null | undefined) => value ? new Date(value).toISOString().slice(0, 10) : "";
    setDraft((current) => ({
      ...current,
      firstName: node.firstName ?? "", middleName: node.middleName ?? "", lastName: node.lastName ?? "",
      nickname: node.nickname ?? "", birthDate: dateInput(node.birthDate), birthPlace: node.birthPlace ?? "",
      deathDate: dateInput(node.deathDate), deathPlace: node.deathPlace ?? "", occupation: node.occupation ?? "", bio: node.bio ?? "",
      bloodGroup: node.bloodGroup ?? "",
    }));
    setIsDeceased(node.isLiving === false || (node.isLiving == null && Boolean(node.deathDate)));
    setEditing(false); setActionError(null); setMenuOpen(false);
  }, [node]);

  useEffect(() => {
    if (profile?.status !== "ready") return;
    const dateInput = (value: string | null | undefined) => value ? new Date(value).toISOString().slice(0, 10) : "";
    setDraft((current) => ({
      ...current,
      currentLocation: profile.profile?.currentLocation ?? "",
      marriageDate: dateInput(profile.profile?.marriageDate),
      nativePlace: profile.profile?.nativePlace ?? "",
      bloodGroup: current.bloodGroup || profile.profile?.bloodGroup || "",
      hereditaryDisorders: profile.profile?.hereditaryDisorders.join("\n") ?? "",
    }));
  }, [profile]);

  const saveDetails = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!node || readOnly) return;
    setSaving(true); setActionError(null);
    try {
      const firstName = (draft.firstName ?? "").trim();
      const middleName = (draft.middleName ?? "").trim();
      const lastName = (draft.lastName ?? "").trim();
      const displayName = [firstName, middleName, lastName].filter(Boolean).join(" ");
      const payload = {
        firstName,
        middleName,
        lastName,
        displayName,
        nickname: (draft.nickname ?? "").trim(), birthDate: draft.birthDate ? new Date(`${draft.birthDate}T00:00:00.000Z`).toISOString() : null,
        birthPlace: (draft.birthPlace ?? "").trim(),
        occupation: (draft.occupation ?? "").trim(), bio: (draft.bio ?? "").trim(),
        ...(tab === "overview"
          ? {
              isLiving: !isDeceased,
              deathDate: isDeceased && draft.deathDate
                ? new Date(`${draft.deathDate}T00:00:00.000Z`).toISOString()
                : null,
              deathPlace: isDeceased ? draft.deathPlace.trim() : "",
            }
          : {}),
        ...(tab === "health" ? { bloodGroup: draft.bloodGroup.trim() } : {}),
      };
      const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}`, {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "Could not save these details.");
      const familyProfileData = tab === "health"
        ? {
            bloodGroup: draft.bloodGroup.trim(),
            hereditaryDisorders: draft.hereditaryDisorders.split(/\r?\n/).map((condition) => condition.trim()).filter(Boolean),
          }
        : tab === "birthplace"
          ? { nativePlace: draft.nativePlace.trim() }
          : {
              currentLocation: draft.currentLocation.trim(),
              marriageDate: draft.marriageDate ? new Date(`${draft.marriageDate}T00:00:00.000Z`).toISOString() : null,
            };
      const profileResponse = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}/family-profile`, {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(familyProfileData),
      });
      const profileResult = await profileResponse.json().catch(() => null);
      if (!profileResponse.ok && profileResponse.status !== 404) throw new Error(profileResult?.message ?? "Person details saved, but family profile details could not be saved.");
      setEditing(false); onPersonChanged(); onRetryProfile();
    } catch (error) { setActionError(error instanceof Error ? error.message : "Could not save these details."); }
    finally { setSaving(false); }
  };

  const deletePerson = async () => {
    if (readOnly || !node || !window.confirm(`Delete ${person.name} from this family tree? This will remove this person from the visible tree.`)) return;
    setDeleting(true); setActionError(null);
    try {
      const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}`, { method: "DELETE", credentials: "same-origin" });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "Could not delete this person.");
      onDeleted();
    } catch (error) { setActionError(error instanceof Error ? error.message : "Could not delete this person."); setDeleting(false); }
  };

  const onPhotoPicked = async (file: File | undefined) => {
    if (!file || !node) return;
    const nodeId = node.id;
    const problem = await validatePhotoFile(file);
    if (problem) return setPhoto({ status: "error", percent: 0, message: problem });

    setPhoto({ status: "uploading", percent: 0, message: null });
    try {
      const url = await uploadAvatar(treeId, file, {
        onProgress: (percent) => setPhoto((p) => (p.status === "uploading" ? { ...p, percent } : p)),
      });
      await savePersonAvatar(treeId, nodeId, url);
      setPhoto({
        status: "saved",
        percent: 100,
        message: "Photo updated.",
      });
      onPhotoChanged();
    } catch (e) {
      setPhoto({ status: "error", percent: 0, message: e instanceof Error ? e.message : "Couldn\u2019t update the photo." });
    }
  };

  // bring keyboard and screen-reader users to the panel when it opens
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!escapeEnabled) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || closingRef.current) return;
      // first Esc leaves the full-screen view, a second one closes the profile
      if (expanded) onToggleExpanded();
      else requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [escapeEnabled, expanded, requestClose, onToggleExpanded]);

  const onTabKeyDown = (e: KeyboardEvent, index: number) => {
    const next = nextTabIndex(e.key, index, TABS.length);
    if (next === null) return;
    e.preventDefault();
    setTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  const saveOverviewField = async (field: OverviewField, value: string) => {
    if (!node || readOnly) throw new Error("This person cannot be edited right now.");

    const isFamilyField =
      field === "currentLocation" || field === "marriageDate" || field === "nativePlace";
    let payload: Record<string, string | null>;

    if (isFamilyField) {
      payload = {
        [field]: field === "marriageDate"
          ? value ? new Date(`${value}T00:00:00.000Z`).toISOString() : null
          : value.trim(),
      };
    } else if (field === "fullName") {
      const parts = value.trim().split(/\s+/).filter(Boolean);
      if (parts.length === 0) throw new Error("Full name cannot be empty.");
      const firstName = parts.shift()!;
      const lastName = parts.length > 1 ? parts.pop()! : "";
      const middleName = parts.join(" ");
      payload = { firstName, middleName, lastName, displayName: value.trim() };
    } else if (field === "birthDate" || field === "deathDate") {
      payload = {
        [field]: value ? new Date(`${value}T00:00:00.000Z`).toISOString() : null,
      };
    } else {
      payload = { [field]: value.trim() };
    }

    const endpoint = isFamilyField
      ? `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}/family-profile`
      : `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}`;
    const response = await fetch(endpoint, {
      method: "PATCH",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(result?.message ?? "Could not save this field.");
    }

    onPersonChanged();
    if (isFamilyField) onRetryProfile();
  };

  const ctx: TabContext = {
    treeId,
    person,
    node,
    model,
    rels,
    profile,
    readOnly,
    onRetryProfile,
    onEdit: () => {
      setEditing(true);
      setActionError(null);
    },
    onSaveOverviewField: saveOverviewField,
    onTreeChanged: onPersonChanged,
  };
  const editFields: Array<[keyof typeof draft, string]> = tab === "health"
    ? [["bloodGroup", "Blood group"]]
    : tab === "birthplace"
      ? [["birthPlace", "Place of birth"], ["nativePlace", "Native place"]]
      : [
          ["firstName", "First name *"],
          ["middleName", "Middle name (optional)"],
          ["lastName", "Last name (optional)"],
          ["nickname", "Known as"],
          ["birthDate", "Date of birth"],
          ["birthPlace", "Place of birth"],
          ...(isDeceased ? [
            ["deathDate", "Date of passing"],
            ["deathPlace", "Place of passing"],
          ] as Array<[keyof typeof draft, string]> : []),
          ["occupation", "Occupation"],
          ["currentLocation", "Current location"],
          ["marriageDate", "Marriage date"],
        ];
  const location = profile?.status === "ready" ? profile.profile?.currentLocation : null;
  const photoSrc =
    [person.avatarUrl, person.fallbackAvatarUrl].find((u): u is string => !!u && !failedSrcs.includes(u)) ?? null;
  const showPhoto = photoSrc !== null;
  const titleId = `${uid}-name`;

  return (
    <>
      <style>{`
        @keyframes fs-profile-slide-out {
          from { transform: translateX(0); opacity: 1; }
          to { transform: translateX(100%); opacity: 0; }
        }
        @keyframes fs-profile-backdrop-out {
          from { opacity: 1; }
          to { opacity: 0; }
        }
      `}</style>
      {/* expanded, wide screens: dims the strip of tree that stays visible; a click there collapses */}
      {expanded && (
        <div
          aria-hidden
          onClick={() => { if (!closingRef.current) onToggleExpanded(); }}
          style={closing ? { animation: `fs-profile-backdrop-out ${CLOSE_DURATION}ms ease-in-out both` } : undefined}
          className="absolute inset-0 z-[2101] bg-black/45 backdrop-blur-[2px] max-md:hidden"
        />
      )}
    <aside
      ref={panelRef}
      inert={closing}
      style={closing ? { animation: `fs-profile-slide-out ${CLOSE_DURATION}ms cubic-bezier(0.4, 0, 0.2, 1) both` } : undefined}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && e.animationName === "fs-profile-slide-out") {
          finishClose();
        }
      }}
      tabIndex={-1}
      role="dialog"
      aria-modal="false"
      aria-labelledby={titleId}
      className={`fs-panel-in absolute right-0 top-0 z-[2102] flex h-full flex-col overflow-hidden border-l border-white/10 text-soft-ivory shadow-[-24px_0_60px_rgba(0,0,0,0.45)] backdrop-blur-xl outline-none transition-[width] duration-300 motion-reduce:transition-none ${
        expanded
          ? "w-screen bg-[#1a0912] md:grid md:w-[calc(100vw-72px)] md:grid-cols-[38%_minmax(0,1fr)] md:grid-rows-[auto_auto_minmax(0,1fr)]"
          : "w-[min(560px,100vw)] bg-[#1a0912]/95"
      }`}
    >
      <button
        type="button"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          requestClose();
        }}
        disabled={closing}
        aria-label="Close profile"
        className={`absolute right-4 top-4 z-[100] pointer-events-auto cursor-pointer grid h-10 w-10 place-items-center rounded-full bg-black/35 text-[20px] leading-none backdrop-blur-sm transition-colors hover:bg-black/55 ${focusRing}`}
      >
        <span aria-hidden>×</span>
      </button>

      {node && !readOnly && (
        <div className="absolute right-16 top-4 z-20">
          <button type="button" aria-label="Person actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className={`grid h-10 w-10 place-items-center rounded-full bg-black/35 text-xl hover:bg-black/55 ${focusRing}`}>⋯</button>
          {menuOpen && <div className="absolute right-0 mt-2 w-44 overflow-hidden rounded-xl border border-white/15 bg-[#24101b] py-1 shadow-xl">
            <button type="button" onClick={() => { setEditing(true); setMenuOpen(false); setTab("overview"); }} className="block w-full px-4 py-2.5 text-left text-sm hover:bg-white/10">Edit details</button>
            {!person.isMe && (
              <button type="button" disabled={deleting} onClick={() => { setMenuOpen(false); void deletePerson(); }} className="block w-full px-4 py-2.5 text-left text-sm text-[#f0a3b8] hover:bg-white/10 disabled:opacity-50">{deleting ? "Deleting…" : "Delete person"}</button>
            )}
          </div>}
        </div>
      )}

      {/* header */}
      <header
        className={`relative h-[200px] shrink-0 overflow-hidden bg-gradient-to-br from-[#5a1b3a] to-[#2a0c1d] sm:h-[250px] ${
          expanded ? "md:col-start-1 md:row-span-3 md:row-start-1 md:h-auto" : ""
        }`}
      >
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoSrc!}
            alt={person.name}
            referrerPolicy="no-referrer"
            onError={() => setFailedSrcs((prev) => [...prev, photoSrc!])}
            className="absolute inset-0 h-full w-full object-cover opacity-60 mix-blend-luminosity sepia-[.35]"
          />
        ) : (
          <span
            aria-hidden
            className="futura-light absolute right-8 top-6 grid h-24 w-24 place-items-center rounded-full border border-white/15 bg-white/5 text-[34px] text-soft-ivory/70"
          >
            {initials(person.name)}
          </span>
        )}
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-[#1a0912] via-[#1a0912]/40 to-transparent" />

        <button
          type="button"
          onClick={onToggleExpanded}
          className={`futura-medium absolute left-4 top-4 z-10 rounded-full border border-white/25 bg-[#12050c]/55 px-3 py-1.5 text-[12px] text-soft-ivory/85 backdrop-blur-sm transition-colors hover:bg-[#12050c]/75 hover:text-white ${focusRing}`}
        >
          {expanded ? "Collapse" : "Expand profile \u2197"}
        </button>

        {node && !readOnly && (
          <div className="absolute left-4 top-14 z-10 flex max-w-[60%] flex-col items-start gap-1.5">
            <button
              type="button"
              disabled={photo.status === "uploading"}
              onClick={() => photoInputRef.current?.click()}
              className={`futura-medium rounded-full border border-white/25 bg-[#12050c]/55 px-3 py-1.5 text-[12px] text-soft-ivory/85 backdrop-blur-sm transition-colors hover:bg-[#12050c]/75 hover:text-white disabled:opacity-60 ${focusRing}`}
            >
              {photo.status === "uploading" ? `Uploading… ${photo.percent}%` : "Change photo"}
            </button>
            <input
              ref={photoInputRef}
              type="file"
              accept={AVATAR_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                void onPhotoPicked(f);
              }}
            />
            <p
              role={photo.status === "error" ? "alert" : "status"}
              className={`futura-medium rounded-lg bg-[#12050c]/70 px-2.5 py-1 text-[12px] backdrop-blur-sm ${photo.message ? "" : "hidden"} ${
                photo.status === "error" ? "text-[#f0a3b8]" : "text-soft-ivory/85"
              }`}
            >
              {photo.message}
            </p>
          </div>
        )}

        <div className={`absolute inset-x-0 bottom-0 px-6 pb-5 ${expanded ? "md:px-8 md:pb-8" : ""}`}>
          {relationLabel && (
            <p className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/70">{relationLabel}</p>
          )}
          <h2 id={titleId} className={`futura-light mt-1 text-[36px] leading-tight ${expanded ? "md:text-[48px]" : ""}`}>
            {person.name}
          </h2>
          {(person.years || location) && (
            <p className="futura-medium mt-1 text-[15px] text-soft-ivory/85">
              {[person.years, location].filter(Boolean).join(" · ")}
            </p>
          )}
          {node?.bio && (
            <p className={`futura-light mt-2 text-[14px] italic text-soft-ivory/60 ${expanded ? "line-clamp-2 md:line-clamp-4" : "line-clamp-2"}`}>
              “{node.bio}”
            </p>
          )}
        </div>
      </header>

      {/* actions: only what is wired up */}
      <div
        className={`grid shrink-0 grid-cols-4 border-y border-white/10 max-sm:grid-cols-2 ${
          expanded ? "md:col-start-2 md:row-start-1 md:border-t-0 md:pr-16" : ""
        }`}
      >
        <button
          type="button"
          onClick={() => setActionError("Messaging is coming soon.")}
          className={`futura-medium border-r border-white/10 py-3 text-[12px] transition-colors hover:bg-white/5 ${focusRing} focus-visible:-outline-offset-2`}
        >
          Message
        </button>
        <button
          type="button"
          onClick={() => setActionError("Calling is coming soon.")}
          className={`futura-medium border-r border-white/10 py-3 text-[12px] transition-colors hover:bg-white/5 ${focusRing} focus-visible:-outline-offset-2`}
        >
          Call
        </button>
        {!readOnly && (
          <button
            type="button"
            onClick={onAddRelative}
            className={`futura-medium py-3 text-[12px] transition-colors hover:bg-white/5 ${focusRing} focus-visible:-outline-offset-2`}
          >
            Add relative
          </button>
        )}
        <button
          type="button"
          onClick={onFocusInTree}
          className={`futura-medium border-l border-white/10 py-3 text-[12px] transition-colors hover:bg-white/5 max-sm:border-l-0 ${focusRing} focus-visible:-outline-offset-2`}
        >
          Show in tree
        </button>
      </div>

      {/* tabs */}
      <div
        role="tablist"
        aria-label={`${person.name} profile sections`}
        className={`flex shrink-0 gap-1 overflow-x-auto border-b border-white/10 px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          expanded ? "md:col-start-2 md:row-start-2" : ""
        }`}
      >
        {TABS.map((t, i) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${t.id}`}
              aria-selected={active}
              aria-controls={`${uid}-panel`}
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.id)}
              onKeyDown={(e) => onTabKeyDown(e, i)}
              className={`futura-medium relative shrink-0 px-3 py-3 text-[12px] transition-colors ${focusRing} focus-visible:-outline-offset-2 ${
                active ? "text-white" : "text-soft-ivory/60 hover:text-white"
              }`}
            >
              {t.label}
              {active && <span aria-hidden className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[#b4506f]" />}
            </button>
          );
        })}
      </div>

      {/* tab content */}
      <div
        role="tabpanel"
        id={`${uid}-panel`}
        aria-labelledby={`${uid}-tab-${tab}`}
        aria-busy={profile?.status === "loading"}
        tabIndex={0}
        className={`fs-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6 outline-none ${focusRing} focus-visible:-outline-offset-2 ${
          expanded ? "md:col-start-2 md:row-start-3 md:px-10 md:py-10" : ""
        }`}
      >
        <div className={expanded ? "max-w-[900px]" : ""}>
          {readOnly && (
            <p className="mb-4 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-soft-ivory/70">
              {node?.isSharedRoot
                ? "This linked profile is read-only. Its name is the snapshot captured when the link was approved."
                : "This profile is shared read-only from another family tree."}
              {node?.sourceTreeId && node.sharedAccessLevel !== "VIEWER_LIMITED" && (
                <a
                  href={`/tree?treeId=${encodeURIComponent(node.sourceTreeId)}`}
                  className="ml-2 underline underline-offset-2"
                >
                  Open shared tree
                </a>
              )}
            </p>
          )}
          {actionError && <p role="alert" className="mb-4 rounded-lg border border-[#b4506f]/50 bg-[#5a1b3a]/25 px-3 py-2 text-sm text-[#f0a3b8]">{actionError}</p>}
          {editing ? (
            <form onSubmit={saveDetails} className="space-y-4">
              <h3 className="futura-medium text-lg">
                {tab === "health" ? "Edit health details" : tab === "birthplace" ? "Edit birthplace details" : "Edit person details"}
              </h3>
              {tab === "overview" && (
                <label className="flex items-center gap-2 text-sm text-soft-ivory/75">
                  <input
                    type="checkbox"
                    checked={isDeceased}
                    onChange={(e) => setIsDeceased(e.target.checked)}
                    className="h-4 w-4 accent-[#b4506f]"
                  />
                  This person is deceased
                </label>
              )}
              <div className="grid grid-cols-2 gap-3">
                {editFields.map(([key, label]) => (
                  <label key={key} className="block text-xs text-soft-ivory/60">
                    {label}
                    {key === "bloodGroup" ? (
                      <select
                        value={draft[key]}
                        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                        className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-soft-ivory outline-none focus:border-[#b4506f] [color-scheme:dark]"
                      >
                        <option value="">Not known</option>
                        {draft.bloodGroup && !BLOOD_GROUPS.some((group) => group === draft.bloodGroup) && (
                          <option value={draft.bloodGroup}>{draft.bloodGroup}</option>
                        )}
                        {BLOOD_GROUPS.map((group) => (
                          <option key={group} value={group}>{group}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        value={draft[key]}
                        type={key === "birthDate" || key === "deathDate" || key === "marriageDate" ? "date" : "text"}
                        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                        className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-soft-ivory outline-none focus:border-[#b4506f]"
                      />
                    )}
                  </label>
                ))}
              </div>
              {tab === "health" && (
                <label className="block text-xs text-soft-ivory/60">
                  Hereditary conditions (one per line)
                  <textarea
                    value={draft.hereditaryDisorders}
                    onChange={(e) => setDraft((d) => ({ ...d, hereditaryDisorders: e.target.value }))}
                    rows={4}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-soft-ivory outline-none focus:border-[#b4506f]"
                  />
                </label>
              )}
              {tab === "overview" && (
                <label className="block text-xs text-soft-ivory/60">About<textarea value={draft.bio} onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))} rows={4} className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-soft-ivory outline-none focus:border-[#b4506f]" /></label>
              )}
              <div className="flex justify-end gap-2"><button type="button" onClick={() => { setEditing(false); setActionError(null); }} className="rounded-full border border-white/20 px-4 py-2 text-sm">Cancel</button><button disabled={saving || !(draft.firstName ?? "").trim()} className="rounded-full bg-[#7b294d] px-5 py-2 text-sm disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button></div>
            </form>
          ) : <>
          {tab === "overview" && <OverviewTab key={person.id} {...ctx} />}
          {tab === "timeline" && <TimelineTab {...ctx} />}
          {tab === "health" && <HealthTab {...ctx} />}
          {tab === "birthplace" && <BirthplaceTab {...ctx} />}
          {tab === "connections" && <ConnectionsTab treeId={treeId} person={person} model={model} rels={rels} onChanged={onRelationshipsChanged} readOnly={readOnly} supportsDerivedRelationships={supportsDerivedRelationships} />}
          {COMING_SOON[tab] && tab !== "connections" && <ComingSoonTab {...COMING_SOON[tab]!} />}
          </>}
        </div>
      </div>
    </aside>
    </>
  );
}