"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type FormEvent } from "react";

import { isPersonDeceased, type Person, type TreeModel } from "@/lib/tree/layout";
import { AVATAR_ACCEPT } from "@/lib/storage/image-validation";
import { savePersonAvatar, uploadAvatar, validatePhotoFile } from "@/lib/tree/avatar-upload";
import { initials, nextTabIndex } from "@/lib/tree/profile-utils";
import { resolveProfileAccess } from "@/lib/tree/profile-access";
import { BLOOD_GROUPS, GENDER_OPTIONS } from "@/lib/tree/person-api";
import type { ApiNode, ApiRelationship } from "@/lib/tree/types";

import BirthplaceTab from "./tabs/BirthplaceTab";
import ComingSoonTab from "./tabs/ComingSoonTab";
import HealthTab from "./tabs/HealthTab";
import OverviewTab from "./tabs/OverviewTab";
import PhotoCropDialog from "./PhotoCropDialog";
import MigrationTab from "./tabs/MigrationTab";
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
  { id: "suggestions", label: "Suggestions" },
] as const;

type TabId = (typeof TABS)[number]["id"];
type SuggestionAccess = { canSuggest: boolean; canReview: boolean };
type ProfileSuggestion = {
  id: string;
  field: string;
  value: unknown;
  previousValue: unknown;
  source: "SUGGESTION" | "DIRECT_EDIT";
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
  reviewedAt: string | null;
  createdBy: { name: string | null };
  reviewedBy: { name: string | null } | null;
};

function formatSuggestionValue(value: unknown) {
  if (value === null || value === undefined || value === "") return "Not provided";
  if (Array.isArray(value)) return value.join(", ") || "None";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  return String(value);
}

const COMING_SOON: Partial<Record<TabId, { title: string; blurb: string }>> = {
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
  isLocalTreeOwner: boolean;
  readOnly: boolean;
  model: TreeModel;
  rels: ApiRelationship[];
  supportsDerivedRelationships: boolean;
  /** "You", "Maternal Grandmother", … or null when not known. */
  relationLabel: string | null;
  profile: ProfileState | null;
  onRetryProfile: () => void;
  onClose: () => void;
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
  isLocalTreeOwner,
  readOnly: viewOnly,
  model,
  rels,
  supportsDerivedRelationships,
  relationLabel,
  profile,
  onRetryProfile,
  onClose,
  escapeEnabled,
  expanded,
  onToggleExpanded,
}: Props) {
  const uid = useId();
  const sharedProfile = Boolean(node?.isSharedNode || node?.isSharedRoot);
  const readOnly = viewOnly || sharedProfile;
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
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [suggestionResult, setSuggestionResult] = useState<{
    treeId: string;
    nodeId: string;
    access: SuggestionAccess;
    suggestions: ProfileSuggestion[];
  } | null>(null);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [suggestionError, setSuggestionError] = useState<string | null>(null);
  const [reviewingSuggestionId, setReviewingSuggestionId] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    firstName: "",
    gender: "UNKNOWN",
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
  const [crop, setCrop] = useState<{ nodeId: string; source: File | string } | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photo, setPhoto] = useState<{ status: "idle" | "uploading" | "saved" | "error"; percent: number; message: string | null }>({
    status: "idle",
    percent: 0,
    message: null,
  });

  const selectedNodeId = node?.id;
  const loadSuggestions = useCallback(async () => {
    if (!selectedNodeId) return;
    setSuggestionsLoading(true);
    setSuggestionError(null);
    try {
      const response = await fetch(
        `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(selectedNodeId)}/suggestions`,
        { credentials: "same-origin" },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.message ?? "Could not load profile suggestions.");
      const result = json?.data as { access: SuggestionAccess; suggestions: ProfileSuggestion[] };
      setSuggestionResult({ treeId, nodeId: selectedNodeId, ...result });
    } catch (error) {
      setSuggestionError(error instanceof Error ? error.message : "Could not load profile suggestions.");
    } finally {
      setSuggestionsLoading(false);
    }
  }, [selectedNodeId, treeId]);

  useEffect(() => {
    void Promise.resolve().then(() => loadSuggestions());
  }, [loadSuggestions]);

  const suggestionAccess = suggestionResult && selectedNodeId &&
    suggestionResult.treeId === treeId && suggestionResult.nodeId === selectedNodeId
    ? suggestionResult.access
    : null;
  const suggestions = suggestionResult && selectedNodeId &&
    suggestionResult.treeId === treeId && suggestionResult.nodeId === selectedNodeId
    ? suggestionResult.suggestions
    : [];

  const submitSuggestions = async (items: Array<{ field: string; value: unknown }>) => {
    if (!node) throw new Error("This person cannot be edited right now.");
    const response = await fetch(
      `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}/suggestions`,
      {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ suggestions: items }),
      },
    );
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new Error(json?.message ?? "Could not submit these suggestions.");
    await loadSuggestions();
  };

  // a new person was selected: forget the last photo result
  useEffect(() => {
    setCrop(null);
    setPhoto({ status: "idle", percent: 0, message: null });
  }, [person.id]);

  useEffect(() => {
    if (!node) return;
    const dateInput = (value: string | null | undefined) => value ? new Date(value).toISOString().slice(0, 10) : "";
    setDraft((current) => ({
      ...current,
      gender: node.gender ?? "UNKNOWN",
      firstName: node.firstName ?? "", middleName: node.middleName ?? "", lastName: node.lastName ?? "",
      nickname: node.nickname ?? "", birthDate: dateInput(node.birthDate), birthPlace: node.birthPlace ?? "",
      deathDate: dateInput(node.deathDate), deathPlace: node.deathPlace ?? "", occupation: node.occupation ?? "", bio: node.bio ?? "",
      bloodGroup: node.bloodGroup ?? "",
    }));
    setIsDeceased(isPersonDeceased(node));
    setEditing(false); setActionError(null); setActionNotice(null); setMenuOpen(false);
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
    if (!node) return;
    setSaving(true); setActionError(null); setActionNotice(null);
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
        ...(draft.gender !== (node.gender ?? "UNKNOWN") ? { gender: draft.gender } : {}),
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

      if (canSuggestChanges && !canReviewSuggestions) {
        const sameValue = (field: string, before: unknown, after: unknown) => {
            const normalize = (value: unknown) => {
              if (field.toLowerCase().endsWith("date")) {
                return value == null || value === "" ? null : String(value).slice(0, 10);
              }
              return value ?? null;
            };
            return JSON.stringify(normalize(before)) === JSON.stringify(normalize(after));
        };
        const proposals: Array<{ field: string; value: unknown }> = [];
        for (const [field, value] of Object.entries(payload)) {
            const current = field === "displayName"
              ? node.displayName || [node.firstName, node.middleName, node.lastName].filter(Boolean).join(" ")
              : node[field as keyof ApiNode];
            if (!sameValue(field, current, value)) proposals.push({ field, value });
        }
        if (profile?.status === "ready") {
            for (const [field, value] of Object.entries(familyProfileData)) {
              if (field === "bloodGroup") continue;
              const current = profile.profile?.[field as keyof NonNullable<typeof profile.profile>]
                ?? (field === "hereditaryDisorders" ? [] : null);
              if (!sameValue(field, current, value)) {
                proposals.push({ field: `familyProfile.${field}`, value });
              }
            }
        }
        if (!proposals.length) throw new Error("No changes to suggest.");
        await submitSuggestions(proposals);
        setEditing(false);
        setActionNotice("Your suggestions were sent to the Memory Keeper.");
        setTab("suggestions");
        return;
      }

      const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}`, {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "Could not save these details.");
      const profileResponse = await fetch(`/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}/family-profile`, {
        method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(familyProfileData),
      });
      const profileResult = await profileResponse.json().catch(() => null);
      if (!profileResponse.ok && profileResponse.status !== 404) throw new Error(profileResult?.message ?? "Person details saved, but family profile details could not be saved.");
      setEditing(false); onPersonChanged(); onRetryProfile(); await loadSuggestions();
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

  const reviewSuggestion = async (suggestionId: string, status: "APPROVED" | "REJECTED") => {
    if (!node || reviewingSuggestionId) return;
    setReviewingSuggestionId(suggestionId);
    setSuggestionError(null);
    try {
      const response = await fetch(
        `/api/trees/${encodeURIComponent(treeId)}/nodes/${encodeURIComponent(node.id)}/suggestions/${encodeURIComponent(suggestionId)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status }),
        },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.message ?? "Could not review this suggestion.");
      await loadSuggestions();
      if (status === "APPROVED") {
        onPersonChanged();
        onRetryProfile();
      }
    } catch (error) {
      setSuggestionError(error instanceof Error ? error.message : "Could not review this suggestion.");
    } finally {
      setReviewingSuggestionId(null);
    }
  };

  const onPhotoPicked = async (file: File | undefined) => {
    if (!file || !node) return;
    const nodeId = node.id;
    const problem = await validatePhotoFile(file);
    if (problem) return setPhoto({ status: "error", percent: 0, message: problem });

    setPhoto({ status: "idle", percent: 0, message: null });
    setCrop({ nodeId, source: file });
  };

  const savePhoto = async (file: File) => {
    if (!node || node.id !== crop?.nodeId) throw new Error("Select the person again.");
    const nodeId = node.id;
    setPhoto({ status: "uploading", percent: 0, message: null });
    try {
      const url = await uploadAvatar(treeId, file, {
        onProgress: (percent) => setPhoto((p) => (p.status === "uploading" ? { ...p, percent } : p)),
      });
      const suggestion = canSuggestChanges && !canReviewSuggestions;
      if (suggestion) {
        await submitSuggestions([{ field: "avatarUrl", value: url }]);
      } else {
        await savePersonAvatar(treeId, nodeId, url);
      }
      setPhoto({
        status: "saved",
        percent: 100,
        message: suggestion ? "Photo submitted for review." : "Photo updated.",
      });
      if (suggestion) {
        setActionNotice("Your photo was sent to the Memory Keeper.");
        setTab("suggestions");
      } else {
        await loadSuggestions();
      }
      setCrop(null);
      if (!suggestion) onPhotoChanged();
    } catch (e) {
      setPhoto({ status: "idle", percent: 0, message: null });
      throw e;
    }
  };

  // bring keyboard and screen-reader users to the panel when it opens
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    if (!escapeEnabled || crop) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || closingRef.current) return;
      // first Esc leaves the full-screen view, a second one closes the profile
      if (expanded) onToggleExpanded();
      else requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [escapeEnabled, expanded, requestClose, onToggleExpanded, crop]);

  const { canReview: canReviewSuggestions, canSuggest: canSuggestChanges } =
    readOnly ? { canReview: false, canSuggest: false } : resolveProfileAccess(isLocalTreeOwner, suggestionAccess);
  const canChangeProfile = canReviewSuggestions || canSuggestChanges;
  const availableTabs = canChangeProfile ? TABS : TABS.filter((item) => item.id !== "suggestions");
  const activeTab = tab === "suggestions" && !canChangeProfile ? "overview" : tab;

  const onTabKeyDown = (e: KeyboardEvent, index: number) => {
    const next = nextTabIndex(e.key, index, availableTabs.length);
    if (next === null) return;
    e.preventDefault();
    setTab(availableTabs[next].id);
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

    if (canSuggestChanges && !canReviewSuggestions) {
      const suggestionField = isFamilyField ? `familyProfile.${field}` : field;
      const suggestedValue = field === "fullName"
        ? value.trim()
        : Object.values(payload)[0];
      await submitSuggestions([{ field: suggestionField, value: suggestedValue }]);
      setActionNotice("Your suggestion was sent to the Memory Keeper.");
      setTab("suggestions");
      return;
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
    await loadSuggestions();
  };

  const ctx: TabContext = {
    treeId,
    person,
    node,
    model,
    rels,
    profile,
    canEdit: canChangeProfile,
    readOnly,
    onRetryProfile,
    onEdit: () => {
      setEditing(true);
      setActionError(null);
      setActionNotice(null);
    },
    onSaveOverviewField: saveOverviewField,
    onTreeChanged: onPersonChanged,
  };
  const editFields: Array<[keyof typeof draft, string]> = activeTab === "health"
    ? [["bloodGroup", "Blood group"]]
    : activeTab === "birthplace"
      ? [["birthPlace", "Place of birth"], ["nativePlace", "Native place"]]
      : [
          ["firstName", "First name *"],
          ["middleName", "Middle name (optional)"],
          ["lastName", "Last name (optional)"],
          ["nickname", "Known as"],
          ["gender", "Gender (optional)"],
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
          ? "w-full bg-[#1a0912] md:grid md:w-[calc(100vw-72px)] md:grid-cols-[38%_minmax(0,1fr)] md:grid-rows-[auto_minmax(0,1fr)]"
          : "w-[min(560px,100%)] bg-[#1a0912]/95"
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

      {node && canChangeProfile && (
        <div className="absolute right-16 top-4 z-20">
          <button type="button" aria-label="Person actions" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)} className={`grid h-10 w-10 place-items-center rounded-full bg-black/35 text-xl hover:bg-black/55 ${focusRing}`}>⋯</button>
          {menuOpen && <div className="absolute right-0 mt-2 w-44 overflow-hidden rounded-xl border border-white/15 bg-[#24101b] py-1 shadow-xl">
            <button type="button" onClick={() => { setEditing(true); setActionNotice(null); setMenuOpen(false); setTab("overview"); }} className="block w-full px-4 py-2.5 text-left text-sm hover:bg-white/10">{canSuggestChanges && !canReviewSuggestions ? "Suggest details" : "Edit details"}</button>
            {canReviewSuggestions && !person.isMe && (
              <button type="button" disabled={deleting} onClick={() => { setMenuOpen(false); void deletePerson(); }} className="block w-full px-4 py-2.5 text-left text-sm text-[#f0a3b8] hover:bg-white/10 disabled:opacity-50">{deleting ? "Deleting…" : "Delete person"}</button>
            )}
          </div>}
        </div>
      )}

      {/* header */}
      <header
        className={`relative h-[200px] shrink-0 overflow-hidden bg-gradient-to-br from-[#5a1b3a] to-[#2a0c1d] sm:h-[250px] ${
          expanded ? "md:col-start-1 md:row-span-2 md:row-start-1 md:h-auto" : ""
        }`}
      >
        {showPhoto ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photoSrc!}
            alt={person.name}
            referrerPolicy="no-referrer"
            onError={() => setFailedSrcs((prev) => [...prev, photoSrc!])}
            className={`absolute inset-0 h-full w-full object-cover opacity-60 ${(editing ? isDeceased : person.deceased) ? "grayscale" : "mix-blend-luminosity sepia-[.35]"}`}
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

        {node && canChangeProfile && (
          <div className="absolute left-4 top-14 z-10 flex max-w-[calc(100%-2rem)] flex-wrap items-center gap-1.5">
            <button
              type="button"
              disabled={photo.status === "uploading"}
              onClick={() => photoInputRef.current?.click()}
              className={`futura-medium rounded-full border border-white/25 bg-[#12050c]/55 px-3 py-1.5 text-[12px] text-soft-ivory/85 backdrop-blur-sm transition-colors hover:bg-[#12050c]/75 hover:text-white disabled:opacity-60 ${focusRing}`}
            >
              {photo.status === "uploading" ? `Uploading… ${photo.percent}%` : "Change photo"}
            </button>
            {photoSrc && (
              <button
                type="button"
                disabled={photo.status === "uploading"}
                onClick={() => setCrop({ nodeId: node.id, source: photoSrc })}
                className={`futura-medium rounded-full border border-white/25 bg-[#12050c]/55 px-3 py-1.5 text-[12px] text-soft-ivory/85 backdrop-blur-sm hover:bg-[#12050c]/75 hover:text-white disabled:opacity-60 ${focusRing}`}
              >
                Crop &amp; adjust
              </button>
            )}
            {crop && crop.nodeId === node.id && (
              <PhotoCropDialog
                source={crop.source}
                onCancel={() => setCrop(null)}
                onSave={savePhoto}
                progress={photo.percent}
              />
            )}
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

      {/* tabs */}
      <div
        role="tablist"
        aria-label={`${person.name} profile sections`}
        className={`flex shrink-0 gap-1 overflow-x-auto border-b border-white/10 px-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          expanded ? "md:col-start-2 md:row-start-1 md:mr-28 md:min-h-[72px] md:items-center" : ""
        }`}
      >
        {availableTabs.map((t, i) => {
          const active = t.id === activeTab;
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
        aria-labelledby={`${uid}-tab-${activeTab}`}
        aria-busy={profile?.status === "loading"}
        tabIndex={0}
        className={`fs-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6 outline-none ${focusRing} focus-visible:-outline-offset-2 ${
          expanded ? "md:col-start-2 md:row-start-2 md:px-10 md:py-10" : ""
        }`}
      >
        <div className={expanded ? "max-w-[900px]" : ""}>
          {sharedProfile && (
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
          {actionNotice && <p role="status" className="mb-4 rounded-lg border border-emerald-300/20 bg-emerald-900/20 px-3 py-2 text-sm text-emerald-100">{actionNotice}</p>}
          {editing ? (
            <form onSubmit={saveDetails} className="space-y-4">
              <h3 className="futura-medium text-lg">
                {activeTab === "health" ? "Edit health details" : activeTab === "birthplace" ? "Edit birthplace details" : "Edit person details"}
              </h3>
              {activeTab === "overview" && (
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
                    {key === "gender" ? (
                      <select
                        value={draft.gender}
                        onChange={(e) => setDraft((d) => ({ ...d, gender: e.target.value }))}
                        className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-soft-ivory [color-scheme:dark]"
                      >
                        {Object.entries(GENDER_OPTIONS).map(([value, text]) => (
                          <option key={value} value={value}>{text}</option>
                        ))}
                      </select>
                    ) : key === "bloodGroup" ? (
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
              {activeTab === "health" && (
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
              {activeTab === "overview" && (
                <label className="block text-xs text-soft-ivory/60">About<textarea value={draft.bio} onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))} rows={4} className="mt-1 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-sm text-soft-ivory outline-none focus:border-[#b4506f]" /></label>
              )}
              <div className="flex justify-end gap-2"><button type="button" onClick={() => { setEditing(false); setActionError(null); }} className="rounded-full border border-white/20 px-4 py-2 text-sm">Cancel</button><button disabled={saving || !(draft.firstName ?? "").trim()} className="rounded-full bg-[#7b294d] px-5 py-2 text-sm disabled:opacity-50">{saving ? "Saving…" : "Save changes"}</button></div>
            </form>
          ) : <>
          {activeTab === "overview" && <OverviewTab key={person.id} {...ctx} />}
          {activeTab === "migration" && <MigrationTab key={person.id} {...ctx} />}
          {activeTab === "timeline" && <TimelineTab {...ctx} />}
          {activeTab === "health" && <HealthTab {...ctx} />}
          {activeTab === "birthplace" && <BirthplaceTab {...ctx} />}
          {activeTab === "connections" && (
            <ConnectionsTab key={person.id}
              treeId={treeId}
              person={person}
              model={model}
              rels={rels}
              canEdit={canReviewSuggestions}
              readOnly={readOnly}
              onChanged={onRelationshipsChanged}
              supportsDerivedRelationships={supportsDerivedRelationships}
            />
          )}
          {activeTab === "suggestions" && (
            <section className="space-y-4">
              <div>
                <h3 className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">
                  Profile suggestions and history
                </h3>
                <p className="mt-2 text-[13px] leading-relaxed text-soft-ivory/60">
                  Proposed values and earlier approved values stay recorded here.
                </p>
              </div>
              {canSuggestChanges && !canReviewSuggestions && (
                <p className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-[13px] text-soft-ivory/70">
                  Your suggestions will not change the profile until a Memory Keeper reviews them.
                </p>
              )}
              {suggestionError && <p role="alert" className="rounded-lg border border-[#b4506f]/50 bg-[#5a1b3a]/25 px-3 py-2 text-sm text-[#f0a3b8]">{suggestionError}</p>}
              {suggestionsLoading && <p className="text-sm text-soft-ivory/60">Loading suggestions…</p>}
              {!suggestionsLoading && suggestions.length === 0 && (
                <p className="rounded-xl border border-dashed border-white/15 px-4 py-6 text-center text-sm text-soft-ivory/55">
                  No suggestions or profile changes have been recorded yet.
                </p>
              )}
              <div className="space-y-3">
                {suggestions.map((suggestion) => (
                  <article key={suggestion.id} className="rounded-2xl border border-white/10 bg-white/[0.025] p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="futura-medium text-sm">
                        {suggestion.field.replace(/^familyProfile\./, "").replace(/([A-Z])/g, " $1")}
                      </h4>
                      <span className={`rounded-full px-2.5 py-1 text-[10px] uppercase tracking-wider ${
                        suggestion.status === "PENDING" ? "bg-amber-400/10 text-amber-200" :
                        suggestion.status === "APPROVED" ? "bg-emerald-400/10 text-emerald-200" :
                        "bg-white/10 text-soft-ivory/55"
                      }`}>
                        {suggestion.status.toLowerCase()}
                      </span>
                    </div>
                    {suggestion.field === "avatarUrl" && typeof suggestion.value === "string" && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={suggestion.value} alt="Suggested profile" className="mt-3 size-20 rounded-xl object-cover" />
                    )}
                    <p className="mt-3 break-words text-sm text-soft-ivory/85">
                      Proposed: {formatSuggestionValue(suggestion.value)}
                    </p>
                    {suggestion.previousValue !== null && (
                      <p className="mt-1 break-words text-xs text-soft-ivory/55">
                        Previous value: {formatSuggestionValue(suggestion.previousValue)}
                      </p>
                    )}
                    <p className="mt-2 text-[11px] text-soft-ivory/45">
                      {suggestion.source === "DIRECT_EDIT" ? "Changed by" : "Suggested by"}{" "}
                      {suggestion.createdBy.name || "a tree member"} · {new Date(suggestion.createdAt).toLocaleString()}
                      {suggestion.reviewedBy?.name && ` · Reviewed by ${suggestion.reviewedBy.name}`}
                    </p>
                    {canReviewSuggestions && suggestion.status === "PENDING" && (
                      <div className="mt-4 flex justify-end gap-2">
                        <button type="button" disabled={!!reviewingSuggestionId} onClick={() => void reviewSuggestion(suggestion.id, "REJECTED")} className="rounded-full border border-white/20 px-3 py-1.5 text-xs hover:bg-white/10 disabled:opacity-50">
                          {reviewingSuggestionId === suggestion.id ? "Reviewing…" : "Keep current value"}
                        </button>
                        <button type="button" disabled={!!reviewingSuggestionId} onClick={() => void reviewSuggestion(suggestion.id, "APPROVED")} className="rounded-full bg-[#79153d] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#90204b] disabled:opacity-50">
                          {reviewingSuggestionId === suggestion.id ? "Reviewing…" : "Approve"}
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}
          {COMING_SOON[tab] && tab !== "connections" && <ComingSoonTab {...COMING_SOON[tab]!} />}
          </>}
        </div>
      </div>
    </aside>
    </>
  );
}
