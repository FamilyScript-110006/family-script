"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import AutoHideTopBar from "./AutoHideTopBar";
import { MobileTreeNotice, useMobileTree } from "./MobileTree";
import AddPersonModal from "./AddPersonModal";
import { mergeBranches, type NameMatchCandidate, type TreeLink } from "@/lib/tree/merge";
import { disconnectTree } from "@/app/tree/connections";
import TreeMinimap, { type MinimapHandle } from "./TreeMinimap";
import TreeTopBar from "./TreeTopBar";
import RelationshipKey from "./RelationshipKey";
import ProfilePanel from "./profile/ProfilePanel";
import { usePersonProfile, useViewerLabels } from "./profile/usePersonProfile";
import {
  buildTreeModel,
  isPersonDeceased,
  visibleIds,
  type DerivedGraphEdge,
  type LayoutConnectorNode,
} from "@/lib/tree/layout";
import { relationLabel } from "@/lib/tree/profile-utils";
import type { TreeEngine } from "@/lib/tree/engine";
import type { ApiNode, ApiRelationship, TreeFilter } from "@/lib/tree/types";

type SharedMatchCandidate = {
  invitationId: string;
  sourceNodeId: string;
  sourceName: string;
  sourceBirthDate: string | null;
  sourceTreeName: string;
  targetNodeId: string;
  targetName: string;
  targetBirthDate: string | null;
};

const FILTERS: Array<{ id: TreeFilter; label: string }> = [
  { id: "everyone", label: "Everyone" },
  { id: "mine", label: "My side" },
  { id: "mother", label: "Mother\u2019s side" },
  { id: "father", label: "Father\u2019s side" },
  { id: "partner", label: "Partner\u2019s side" },
  { id: "descendants", label: "Descendants" },
];

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new Error(json?.message ?? "Could not load your tree.");
  return (json?.data ?? json) as T;
}

const offsetsKey = (treeId: string, userId: string) => `fs-tree-offsets:${treeId}:${userId}`;
const nameMatchDecisionsKey = (treeId: string) => `fs-tree-name-match-decisions:${treeId}`;

function readLegacyOffsets(treeId: string, userId: string): Record<string, number> | undefined {
  try {
    const raw = localStorage.getItem(offsetsKey(treeId, userId));
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return undefined;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    }
    return out;
  } catch {
    return undefined;
  }
}

function readNameMatchDecisions(treeId: string): Record<string, boolean> {
  const raw = window.localStorage.getItem(nameMatchDecisionsKey(treeId));
  if (!raw) return {};

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new Error("Saved same-person choices are invalid. Clear this site's saved data and try again.");
    }
    throw error;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("Saved same-person choices are invalid. Clear this site's saved data and try again.");
  }

  const decisions: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (typeof value === "boolean") decisions[key] = value;
  }
  return decisions;
}

function removeLegacyOffsets(treeId: string, userId: string) {
  try {
    localStorage.removeItem(offsetsKey(treeId, userId));
  } catch {
    // The database remains the source of truth if browser storage is unavailable.
  }
}

async function saveTreeOffsets(treeId: string, offsets: Record<string, number>) {
  const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/layout`, {
    method: "PATCH",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(offsets),
  });
  const json = await response.json().catch(() => null);
  if (!response.ok) throw new Error(json?.message ?? "Could not save your tree layout.");
}

async function loadTreeOffsets(treeId: string, userId: string, readOnly: boolean) {
  const legacyOffsets = readLegacyOffsets(treeId, userId);

  try {
    const preference = await getJson<{ offsets: Record<string, number>; exists: boolean }>(
      `/api/trees/${encodeURIComponent(treeId)}/layout`,
    );
    if (readOnly) return { offsets: preference.exists ? preference.offsets : legacyOffsets ?? {}, error: "" };
    if (preference.exists || !legacyOffsets) {
      removeLegacyOffsets(treeId, userId);
      return { offsets: preference.offsets, error: "" };
    }

    await saveTreeOffsets(treeId, legacyOffsets);
    removeLegacyOffsets(treeId, userId);
    return { offsets: legacyOffsets, error: "" };
  } catch (error) {
    return {
      offsets: legacyOffsets ?? {},
      error: `Could not sync saved node positions with the database: ${
        error instanceof Error ? error.message : "Unknown error"
      }`,
    };
  }
}

const glass =
  "rounded-full border border-white/10 bg-[#1b0b14]/80 backdrop-blur-md text-soft-ivory futura-medium";

type TreeViewProps = {
  treeId: string;
  userId: string;
  isTreeOwner: boolean;
  addPersonOnMount?: boolean;
  links: TreeLink[];
  joined: {id:string;name:string}[];
};

export default function TreeView(props: TreeViewProps) {
  const mobile = useMobileTree();
  if (mobile === null) return null;
  return <TreeCanvas key={mobile ? "mobile" : "desktop"} {...props} readOnly={mobile} />;
}

function TreeCanvas({
  treeId, userId, isTreeOwner, addPersonOnMount = false, links, joined, readOnly,
}: TreeViewProps & {readOnly: boolean}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<TreeEngine | null>(null);
  const layoutSaveQueueRef = useRef<Promise<void>>(Promise.resolve());
  const minimapRef = useRef<MinimapHandle>(null);

  const [data, setData] = useState<{
    base: { nodes: ApiNode[]; rels: ApiRelationship[] };
    origins: ReturnType<typeof mergeBranches>["origins"];
    missing: boolean;
    nodes: ApiNode[];
    rels: ApiRelationship[];
    matchCandidates: SharedMatchCandidate[];
    canReviewSharedNodeMatches: boolean;
    derivedEdges: DerivedGraphEdge[];
    viewerNodeId: string | null;
    connectorNodes: LayoutConnectorNode[];
    supportsDerivedRelationships: boolean;
  } | null>(null);
  const [error, setError] = useState("");
  const [layoutError, setLayoutError] = useState("");
  const [nameMatchDecisions, setNameMatchDecisions] = useState<Record<string, boolean>>({});
  const [matchReviewError, setMatchReviewError] = useState("");
  const [reviewingMatch, setReviewingMatch] = useState<string | null>(null);
  const [nameMatchPrompt, setNameMatchPrompt] = useState<NameMatchCandidate | null>(null);
  const [filter, setFilter] = useState<TreeFilter>("everyone");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hovered, setHovered] = useState<{ id: string; x: number; y: number } | null>(null);
  /** Profile layout only: full-screen detail view vs. side panel. Not related to tree generations. */
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [addPersonOpen, setAddPersonOpen] = useState(addPersonOnMount && !readOnly);
  const [addPersonConnectedId, setAddPersonConnectedId] = useState<string | null>(null);
  const [unplacedOpen, setUnplacedOpen] = useState(false);

  const pendingFocusRef = useRef<string | null>(null);

  useEffect(() => {
    if (addPersonOnMount) {
      const url = new URL(window.location.href);
      url.searchParams.delete("add");
      window.history.replaceState(null, "", url);
    }
  }, [addPersonOnMount]);

  // Selection comes from the canvas (and from closing the panel). Once nobody is selected the
  // profile is gone, so the next one opens in the compact layout again.
  const handleSelect = useCallback((id: string | null) => {
    setSelectedId(id);
    if (!id) setProfileExpanded(false);
  }, []);

  const load = useCallback(async () => {
    setNameMatchPrompt(null);
    let savedNameMatchDecisions: Record<string, boolean> = {};
    try {
      savedNameMatchDecisions = readNameMatchDecisions(treeId);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read saved same-person choices.");
    }
    const [treeData, graph] = await Promise.all([
      getJson<{nodes:ApiNode[];relationships:ApiRelationship[];matchCandidates:SharedMatchCandidate[];canReviewSharedNodeMatches:boolean}>(`/api/trees/${encodeURIComponent(treeId)}/tree-data`),
      getJson<{
        derivedEdges: DerivedGraphEdge[];
        viewerNodeId: string | null;
        connectorNodes: LayoutConnectorNode[];
        supportsDerivedRelationships: boolean;
      }>(`/api/trees/${encodeURIComponent(treeId)}/graph`),
    ]);
    const {nodes, relationships:rels} = treeData;
    const branches = await Promise.all(links.map(async link => {
      const url = "/api/trees/" + encodeURIComponent(link.invitedTreeId);
      try {
        const [nodes, rels] = await Promise.all([
          getJson<ApiNode[]>(url + "/nodes"), getJson<ApiRelationship[]>(url + "/relationships")
        ]);
        return { link, nodes, rels };
      } catch { return null; }
    }));
    const merged = mergeBranches(
      nodes,
      rels,
      branches.filter((branch) => branch !== null),
      { ...savedNameMatchDecisions, ...nameMatchDecisions },
    );
    setData({
      ...merged,
      matchCandidates: treeData.matchCandidates ?? [],
      canReviewSharedNodeMatches: !readOnly && treeData.canReviewSharedNodeMatches,
      base: {nodes, rels},
      missing: branches.includes(null),
      derivedEdges: graph.derivedEdges,
      viewerNodeId: graph.viewerNodeId,
      connectorNodes: graph.connectorNodes,
      supportsDerivedRelationships: graph.supportsDerivedRelationships,
    });
    setNameMatchPrompt(merged.nameMatches[0] ?? null);
  }, [treeId, links, nameMatchDecisions]);

  const answerNameMatch = (samePerson: boolean) => {
    if (!nameMatchPrompt) return;
    const decisions = {
      ...nameMatchDecisions,
      [nameMatchPrompt.key]: samePerson,
    };
    try {
      window.localStorage.setItem(nameMatchDecisionsKey(treeId), JSON.stringify(decisions));
    } catch (e) {
      setError(e instanceof Error ? `Could not remember this choice: ${e.message}` : "Could not remember this choice.");
    }
    setNameMatchPrompt(null);
    setNameMatchDecisions(decisions);
  };

  const reviewSharedMatch = useCallback(
    async (candidate: SharedMatchCandidate, targetNodeId: string | null) => {
      const actionKey = `${candidate.invitationId}:${candidate.sourceNodeId}`;
      setReviewingMatch(actionKey);
      setMatchReviewError("");
      try {
        const response = await fetch(
          `/api/trees/${encodeURIComponent(treeId)}/shared-node-matches`,
          {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              invitationId: candidate.invitationId,
              sourceNodeId: candidate.sourceNodeId,
              targetNodeId,
            }),
          },
        );
        const json = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(json?.message ?? "Could not save this match decision.");
        }
        await load();
      } catch (caught) {
        setMatchReviewError(
          caught instanceof Error ? caught.message : "Could not save this match decision.",
        );
      } finally {
        setReviewingMatch(null);
      }
    },
    [load, treeId],
  );

  useEffect(() => {
    let alive = true;
    void Promise.resolve().then(() => alive ? load() : undefined).catch((e: Error) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [load]);

  const { placedNodes, unplacedNodes } = useMemo(() => {
    if (!data) return { placedNodes: [], unplacedNodes: [] };
    const connectedIds = new Set<string>();
    for (const link of links) connectedIds.add(link.localId);
    for (const relationship of data.rels) {
      connectedIds.add(relationship.sourceNodeId);
      connectedIds.add(relationship.targetNodeId);
    }
    return {
      placedNodes: data.nodes.filter((node) => connectedIds.has(node.id)),
      unplacedNodes: data.nodes.filter((node) => !connectedIds.has(node.id)),
    };
  }, [data, links]);

  useEffect(() => {
    let refreshTimer: number | null = null;
    const refreshWhenVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        load().catch((caught: unknown) => {
          setError(caught instanceof Error ? caught.message : "Could not refresh your tree.");
        });
      }, 200);
    };

    window.addEventListener("focus", refreshWhenVisible);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      window.removeEventListener("focus", refreshWhenVisible);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [load]);

  const model = useMemo(
    () =>
      data
        ? buildTreeModel(
            placedNodes,
            data.rels,
            userId,
            data.derivedEdges,
            data.viewerNodeId,
            data.connectorNodes,
          )
        : null,
    [data, placedNodes, userId],
  );

  const viewerLabels = useViewerLabels(treeId, data?.viewerNodeId ?? model?.meId ?? null, data);
  const latestLabels = useRef(viewerLabels);
  useEffect(() => {
    latestLabels.current = viewerLabels;
    engineRef.current?.setViewerLabels(viewerLabels);
  }, [viewerLabels]);

  // mount / unmount the Pixi canvas
  useEffect(() => {
    const host = hostRef.current;
    if (!model || !host) return;
    let cancelled = false;
    let engine: TreeEngine | null = null;

    void (async () => {
      try {
        const [{ TreeEngine }, layout] = await Promise.all([
          import("@/lib/tree/engine"),
          loadTreeOffsets(treeId, userId, readOnly),
        ]);
        if (cancelled) return;
        setLayoutError(layout.error);

        engine = new TreeEngine(
          host,
          model,
          {
            onSelect: handleSelect,
            readOnly,
            onAddPerson: readOnly ? undefined : (connectedId) => {
              setAddPersonConnectedId(connectedId);
              setAddPersonOpen(true);
            },
            onHover: readOnly ? undefined : (id, x, y) => setHovered(id ? { id, x, y } : null),
            onOffsetsChange: readOnly ? undefined : (offsets) => {
              layoutSaveQueueRef.current = layoutSaveQueueRef.current.then(async () => {
                try {
                  await saveTreeOffsets(treeId, offsets);
                  removeLegacyOffsets(treeId, userId);
                  if (!cancelled) setLayoutError("");
                } catch (error) {
                  if (!cancelled) {
                    setLayoutError(
                      `Could not save node positions: ${
                        error instanceof Error ? error.message : "Unknown error"
                      }`,
                    );
                  }
                }
              });
            },
            onViewChange: (snapshot) => minimapRef.current?.update(snapshot),
          },
          layout.offsets,
        );
        engineRef.current = engine;
        await engine.init();
        if (cancelled) return;
        engine.setViewerLabels(latestLabels.current);
        if (pendingFocusRef.current) {
          engine.focusNode(pendingFocusRef.current);
          pendingFocusRef.current = null;
        }
      } catch (error) {
        if (!cancelled) {
          setError(error instanceof Error ? error.message : "Could not render your tree.");
        }
      }
    })();

    return () => {
      cancelled = true;
      engineRef.current = null;
      engine?.destroy();
    };
  }, [model, treeId, userId, handleSelect, readOnly]);

  useEffect(() => {
    if (model) engineRef.current?.setVisible(visibleIds(model, filter));
  }, [filter, model]);

  const shown = model ? (visibleIds(model, filter)?.size ?? model.people.length) : 0;
  const selected = model?.people.find((p) => p.id === selectedId) ?? null;
  const selectedNode = data?.nodes.find((n) => n.id === selectedId) ?? null;
  const addBranch = addPersonConnectedId ? data?.origins.get(addPersonConnectedId) : undefined;
  const addSource = addBranch ?? data?.base;
  const profileBranch = selectedId ? data?.origins.get(selectedId) : undefined;
  const profileTreeId = profileBranch?.link.invitedTreeId ?? treeId;
  const profileSource = profileBranch ?? data?.base;
  const profileModel = useMemo(() => links.length && profileSource
    ? buildTreeModel(profileSource.nodes, profileSource.rels, userId) : model,
    [links, profileSource, userId, model]);
  const defaultConnectedNodeId =
    addPersonConnectedId ??
    (selectedId && !profileBranch && placedNodes.some((node) => node.id === selectedId) ? selectedId : null) ??
    addSource?.nodes.find((node) => node.linkedUserId === userId)?.id ??
    placedNodes.find(n=>!data?.origins.has(n.id))?.id ??
    null;

  const openAddRelative = (nodeId: string) => {
    setAddPersonConnectedId(nodeId);
    setAddPersonOpen(true);
  };

  // profile data for the open person (cached) and "how are they related to me"
  const { state: profileState, retry: retryProfile } = usePersonProfile(profileTreeId, selected ? selected.id : null);
  const closeProfile = useCallback(() => {
    if (engineRef.current) engineRef.current.clearSelection();
    else handleSelect(null);
  }, [handleSelect]);

  const navigateMinimap = useCallback((wx: number, wy: number) => engineRef.current?.panToWorld(wx, wy), []);

  const expanded = profileExpanded && !!selected;
  const compactPanel = !!selected && !expanded;

  return (
    <div
      className="absolute inset-0 z-[900] h-full w-full overflow-hidden text-soft-ivory"
      style={
        {
          background:
            "radial-gradient(ellipse at 50% 45%, #3a0f26 0%, #1e0a17 45%, #10070d 100%)",
          "--panel-w": compactPanel ? "min(560px, 100vw)" : "0px",
        } as CSSProperties
      }
    >
      <div
        ref={hostRef}
        className="absolute inset-0"
      />
      {unplacedNodes.length > 0 && (
        <div className="absolute left-6 top-20 z-[30] w-[min(340px,calc(100vw-3rem))]">
          <button
            type="button"
            aria-expanded={unplacedOpen}
            onClick={() => setUnplacedOpen((open) => !open)}
            className="flex w-full items-center gap-3 rounded-2xl border border-white/15 bg-[#1b0a13]/90 px-4 py-3 text-left text-soft-ivory shadow-lg backdrop-blur-md"
          >
            <span className="flex shrink-0 -space-x-2">
              {unplacedNodes.slice(0, 3).map((node) => {
                const name = node.displayName?.trim() || [node.firstName, node.lastName].filter(Boolean).join(" ");
                return node.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={node.id} src={node.avatarUrl} alt="" className={`size-8 rounded-full border border-[#1b0a13] object-cover ${isPersonDeceased(node) ? "grayscale" : ""}`} />
                ) : (
                  <span key={node.id} className="grid size-8 place-items-center rounded-full border border-[#1b0a13] bg-[#5a1b3a] text-[10px]">
                    {name.slice(0, 2).toUpperCase()}
                  </span>
                );
              })}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-semibold">
                {unplacedNodes.length} unplaced {unplacedNodes.length === 1 ? "person" : "people"}
              </span>
            </span>
            <span aria-hidden className="text-[20px] leading-none">{unplacedOpen ? "⌄" : "→"}</span>
          </button>
          {unplacedOpen && (
            <div className="mt-2 space-y-2 rounded-2xl border border-white/10 bg-[#1b0a13]/95 p-2 shadow-xl backdrop-blur-md">
              {unplacedNodes.map((node) => {
                const name = node.displayName?.trim() || [node.firstName, node.lastName].filter(Boolean).join(" ");
                return (
                  <div
                    key={node.id}
                    className="rounded-xl border border-white/10 bg-white/[0.03] p-3"
                  >
                    <p className="truncate text-[13px] font-medium">
                      {name}
                      {node.linkedUserId === userId && <span className="ml-2 text-[10px] uppercase tracking-wider text-[#e7c98f]">You</span>}
                    </p>
                    {!readOnly && <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openAddRelative(node.id)}
                        className="rounded-full border border-white/15 px-3 py-1.5 text-[11px] hover:bg-white/10"
                      >
                        Add a relative
                      </button>
                    </div>}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
      {layoutError && (
        <div
          role="alert"
          className="absolute bottom-20 left-6 z-[20] max-w-[28rem] rounded-xl border border-red-300/20 bg-[#1b0a13]/95 px-4 py-3 text-xs text-soft-ivory shadow-lg"
        >
          {layoutError}
        </div>
      )}
      {hovered && !selectedId && (() => {
        const p = model?.people.find((person) => person.id === hovered.id);
        const n = data?.nodes.find((node) => node.id === hovered.id);
        if (!p) return null;
        return (
          <div
            className="pointer-events-none absolute z-[100] w-[230px] rounded-xl border border-white/15 bg-[#1b0a13]/95 p-4 text-soft-ivory shadow-[0_14px_45px_rgba(0,0,0,.5)] backdrop-blur-xl"
            style={{ left: Math.max(12, hovered.x + 18), top: Math.max(12, hovered.y + 18) }}
          >
            <p className="futura-medium text-[10px] uppercase tracking-[.2em] text-soft-ivory/55">Family member</p>
            <p className="futura-medium mt-1 text-[17px]">{p.name}</p>
            <p className="mt-1 text-[12px] text-soft-ivory/65">{[p.years, n?.birthPlace].filter(Boolean).join(" · ") || "Details not added"}</p>
            {n?.occupation && <p className="mt-2 text-[12px] text-soft-ivory/75">{n.occupation}</p>}
            <p className="mt-3 border-t border-white/10 pt-2 text-[10px] text-soft-ivory/45">Click to open profile</p>
          </div>
        );
      })()}

      {readOnly ? <MobileTreeNotice /> : <>
      <AutoHideTopBar keepOpen={createOpen}>
        <TreeTopBar
          treeId={treeId}
          onCreateOpenChange={setCreateOpen}
          onAddPerson={() => {
            setAddPersonConnectedId(null);
            setAddPersonOpen(true);
          }}
        />
      </AutoHideTopBar>

      {data && data.matchCandidates.length > 0 && (
        <aside className="absolute bottom-24 left-6 z-[90] w-[min(380px,calc(100vw-2rem))] rounded-2xl border border-white/15 bg-[#1b0a13]/95 text-soft-ivory shadow-[0_14px_45px_rgba(0,0,0,.5)]">
          <details className="group">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-[#d58ca4]">
              Review {data.matchCandidates.length} possible duplicate
              {data.matchCandidates.length === 1 ? "" : "s"}
            </summary>
            <div className="max-h-[45vh] overflow-y-auto border-t border-white/10 px-4 py-2">
              <p className="mb-2 text-xs leading-5 text-soft-ivory/70">
                Suggestions do not change either person&rsquo;s saved record.
              </p>
              {data.matchCandidates.map((candidate) => {
                const actionKey = `${candidate.invitationId}:${candidate.sourceNodeId}`;
                const busy = reviewingMatch === actionKey;
                return (
                  <div
                    key={`${actionKey}:${candidate.targetNodeId}`}
                    className="border-t border-white/10 py-3"
                  >
                    <p className="text-sm leading-5">
                      <strong>{candidate.sourceName}</strong>
                      <span className="text-soft-ivory/65"> from {candidate.sourceTreeName} may be </span>
                      <strong>{candidate.targetName}</strong>
                    </p>
                    <p className="mt-1 text-xs text-soft-ivory/60">
                      {candidate.sourceBirthDate
                        ? `Birthdate: ${candidate.sourceBirthDate.slice(0, 10)}`
                        : "Shared birthdate not provided"}
                      {candidate.targetBirthDate
                        ? ` · Existing: ${candidate.targetBirthDate.slice(0, 10)}`
                        : ""}
                    </p>
                    {data.canReviewSharedNodeMatches ? (
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void reviewSharedMatch(candidate, candidate.targetNodeId)}
                          className="rounded-full bg-[#5a1b3a] px-3 py-1.5 text-xs text-white hover:bg-[#6e2447] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d58ca4] disabled:opacity-50"
                        >
                          {busy ? "Saving…" : "Merge for this tree"}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void reviewSharedMatch(candidate, null)}
                          className="rounded-full border border-white/20 px-3 py-1.5 text-xs hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d58ca4] disabled:opacity-50"
                        >
                          Keep separate
                        </button>
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-soft-ivory/60">
                        Ask a tree owner or editor to review this match.
                      </p>
                    )}
                  </div>
                );
              })}
              {matchReviewError && (
                <p role="alert" className="py-2 text-xs text-[#f0a3b8]">
                  {matchReviewError}
                </p>
              )}
            </div>
          </details>
        </aside>
      )}

      <AddPersonModal
        open={addPersonOpen}
        onClose={() => {
          setAddPersonOpen(false);
          setAddPersonConnectedId(null);
        }}
        treeId={addBranch?.link.invitedTreeId ?? treeId}
        nodes={addSource?.nodes ?? []}
        relationships={addSource?.rels ?? []}
        hasYouNode={addSource?.nodes.some((node) => node.linkedUserId === userId) ?? false}
        defaultConnectedId={defaultConnectedNodeId}
        onCreated={async (nodeId, connected) => {
          pendingFocusRef.current = connected ? nodeId : null;
          setAddPersonOpen(false);
          setAddPersonConnectedId(null);
          setUnplacedOpen(!connected);
          try {
            await load();
          } catch (e) {
            pendingFocusRef.current = null;
            setError(e instanceof Error ? e.message : "Could not refresh your tree.");
          }
        }}
      />

      </>}
      {!readOnly && nameMatchPrompt && (
        <div className="fixed inset-0 z-[2300] grid place-items-center bg-black/65 p-4 backdrop-blur-sm">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="tree-name-match-title"
            className="futura-medium w-full max-w-lg rounded-3xl border border-white/10 bg-[#1b0b14] p-6 text-soft-ivory shadow-2xl"
          >
            <p className="text-xs uppercase tracking-[0.16em] text-[#efadc2]">
              Possible duplicate
            </p>
            <h2 id="tree-name-match-title" className="mt-2 text-xl">
              Are these the same person?
            </h2>
            <p className="mt-4 leading-relaxed text-soft-ivory/80">
              <span className="font-semibold">{nameMatchPrompt.incomingName}</span>
              {" "}in <span className="font-semibold">{nameMatchPrompt.treeName}</span>
              {" "}has the same name as{" "}
              <span className="font-semibold">{nameMatchPrompt.localName}</span>
              {" "}in your tree.
            </p>
            <p className="mt-3 text-sm text-soft-ivory/60">
              Choosing yes combines their relationships in this view and fills empty profile fields from the other tree. Your existing values take priority, and we will remember your choice for this pair.
            </p>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button
                type="button"
                onClick={() => answerNameMatch(false)}
                className="rounded-full border border-white/20 px-4 py-2.5 text-sm hover:bg-white/10"
              >
                No, keep separate
              </button>
              <button
                type="button"
                onClick={() => answerNameMatch(true)}
                className="rounded-full bg-[#79153d] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#90204b]"
              >
                Yes, same person
              </button>
            </div>
          </section>
        </div>
      )}

      {/* filters */}
      <div className={`absolute left-6 top-6 flex max-w-[calc(100%-9rem)] items-center gap-1 overflow-x-auto whitespace-nowrap p-1.5 [scrollbar-width:none] md:max-w-[calc(100%-var(--panel-w)-16rem)] ${glass}`}>
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-4 py-2 text-[14px] transition-colors ${
              filter === f.id ? "bg-[#5a1b3a] text-white" : "text-soft-ivory/70 hover:text-white"
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="mx-2 h-5 w-px bg-white/15" />
        <span className="pr-3 text-[13px] text-soft-ivory/80">
          {filter === "everyone" ? "Everyone" : "Showing"} · {shown} people
        </span>
      </div>

      {!expanded && <RelationshipKey compact={compactPanel} />}
      {!!joined.length && !expanded && (
        <details className="absolute left-6 bottom-20 z-30 max-w-[85vw] rounded-2xl border border-white/15 bg-[#21101b] px-4 py-3 text-sm">
          <summary className="cursor-pointer">{data?.missing ? "Some trees unavailable" : "Shared trees"} ({joined.length})</summary>
          {joined.map(tree => {
            const linked = links.some(link=>link.invitedTreeId===tree.id);
            return <div key={tree.id} className="mt-3 flex flex-wrap gap-4">
            <a className="underline" href={"/tree?treeId="+encodeURIComponent(tree.id)}>{tree.name}</a>
            {!readOnly && <a href={"/tree?connect=1&treeId="+encodeURIComponent(tree.id)}>{linked?"Change connection":"Connect tree"}</a>}
            {!readOnly && linked && <button onClick={async () => {
              try { await disconnectTree(tree.id); }
              catch { setError("Could not disconnect the tree."); }
            }}>Disconnect</button>}
          </div>})}
        </details>
      )}

      {/* person profile */}
      {selected && model && (
        <ProfilePanel
          readOnly={readOnly}
          treeId={profileTreeId}
          onPhotoChanged={() => {
            load().catch(() => {});
          }}
          onRelationshipsChanged={() => {
            load().catch(() => {});
          }}
          onPersonChanged={() => { load().catch(() => {}); }}
          onDeleted={() => { setSelectedId(null); engineRef.current?.clearSelection(); load().catch(() => {}); }}
          person={selected}
          node={selectedNode}
          isLocalTreeOwner={isTreeOwner && !profileBranch}
          model={profileModel ?? model}
          rels={profileSource?.rels ?? []}
          supportsDerivedRelationships={data?.supportsDerivedRelationships ?? false}
          relationLabel={relationLabel(model, viewerLabels, selected)}
          profile={profileState}
          onRetryProfile={retryProfile}
          onClose={closeProfile}
          escapeEnabled={!addPersonOpen}
          expanded={expanded}
          onToggleExpanded={() => setProfileExpanded((v) => !v)}
        />
      )}

      {/*
        Minimap: bottom-right, beside the profile panel when it is open. Hidden while the profile
        is full screen, and while a side panel leaves no room for it (< lg). It sits above the
        toolbar row on narrower screens so the two never overlap. It is hidden with CSS rather
        than unmounted so it keeps its last snapshot.
      */}
      {model && (
        <div
          className={`absolute z-[5] ${
            expanded
              ? "hidden"
              : compactPanel
                ? "bottom-[5.75rem] max-lg:hidden"
                : "bottom-28 sm:bottom-[5.75rem] lg:bottom-6"
          }`}
          style={{ right: "calc(var(--panel-w) + 1.5rem)" }}
        >
          <TreeMinimap ref={minimapRef} onNavigate={navigateMinimap} />
        </div>
      )}

      {/* toolbar */}
      <div
        className={`absolute bottom-6 flex -translate-x-1/2 items-center overflow-hidden ${glass}`}
        style={{ left: "calc((100% - var(--panel-w)) / 2)" }}
      >
        {[
          { label: "\u2212", run: (engine:TreeEngine) => engine.zoomBy(1 / 1.2), narrow: true },
          { label: "+", run: (engine:TreeEngine) => engine.zoomBy(1.2), narrow: true },
          { label: "Fit all", run: (engine:TreeEngine) => engine.fit() },
          { label: "Focus on me", run: (engine:TreeEngine) => engine.focusMe() },
          ...(readOnly ? [] : [{ label: "Reset layout", run: (engine:TreeEngine) => engine.resetLayout(), narrow: false }]),
        ].map((b, i) => (
          <button
            key={b.label}
            type="button"
            onClick={() => { if (engineRef.current) b.run(engineRef.current); }}
            className={`py-3.5 text-[14px] transition-colors hover:bg-white/10 ${
              b.narrow ? "w-12 text-[18px] max-md:w-9" : "whitespace-nowrap px-5 max-md:px-2 max-md:text-xs"
            } ${i > 0 ? "border-l border-white/10" : ""}`}
          >
            {b.label}
          </button>
        ))}
      </div>

      {/* states */}
      {!data && !error && (
        <p className="futura-light absolute inset-0 grid place-items-center text-[15px] text-soft-ivory/70">
          Gathering your family…
        </p>
      )}
      {error && (
        <div className="absolute inset-0 grid place-items-center">
          <p role="alert" className="futura-light rounded-2xl border border-white/15 px-6 py-4 text-[15px]">
            {error}
          </p>
        </div>
      )}
    </div>
  );
}
