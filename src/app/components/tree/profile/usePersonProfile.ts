"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import type { FamilyProfile } from "@/lib/tree/types";

export type ProfileState =
  | { status: "loading" }
  | { status: "ready"; profile: FamilyProfile | null }
  | { status: "unavailable" } // this kind of tree has no family profile
  | { status: "error"; message: string };

class HttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** Reads `data` strictly: a null payload stays null (it is not the envelope). */
async function fetchData<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { credentials: "same-origin" });
  const json = await res.json().catch(() => null);
  if (!res.ok) throw new HttpError(json?.message ?? "Request failed.", res.status);
  return (json?.data ?? null) as T | null;
}

/**
 * The family profile (current location, marriage date, hereditary conditions)
 * of the selected person. One request per person per session: results are
 * cached, so switching back to someone does not refetch.
 */
export function usePersonProfile(treeId: string, nodeId: string | null) {
  const [cache, setCache] = useState<Record<string, ProfileState>>({});
  const [attempt, setAttempt] = useState(0);
  const requested = useRef(new Set<string>());

  useEffect(() => {
    if (!nodeId || requested.current.has(nodeId)) return;
    requested.current.add(nodeId);

    fetchData<FamilyProfile>(`/api/trees/${treeId}/nodes/${nodeId}/family-profile`)
      .then((profile) => setCache((c) => ({ ...c, [nodeId]: { status: "ready", profile } })))
      .catch((e: unknown) => {
        if (e instanceof HttpError && e.status === 400) {
          // organisation / tribe trees have no family profile: not an error
          setCache((c) => ({ ...c, [nodeId]: { status: "unavailable" } }));
          return;
        }
        requested.current.delete(nodeId); // allow a retry
        const message = e instanceof Error ? e.message : "Could not load this profile.";
        setCache((c) => ({ ...c, [nodeId]: { status: "error", message } }));
      });
  }, [treeId, nodeId, attempt]);

  const retry = useCallback(() => {
    if (!nodeId) return;
    requested.current.delete(nodeId);
    setCache((c) => {
      const next = { ...c };
      delete next[nodeId];
      return next;
    });
    setAttempt((n) => n + 1);
  }, [nodeId]);

  const state: ProfileState | null = nodeId ? (cache[nodeId] ?? { status: "loading" }) : null;
  return { state, retry };
}

/**
 * "How is everyone related to me" labels, from the existing
 * derived-relationships endpoint: one request for the whole tree, repeated
 * only when people or relationships are added or removed (`revision`).
 * Returns null until loaded, and an empty map where labels are unavailable.
 */
export function useViewerLabels(
  treeId: string,
  meId: string | null,
  revision: string,
): Map<string, string> | null {
  const [result, setResult] = useState<{ key: string; labels: Map<string, string> } | null>(null);
  const key = `${treeId}:${meId}:${revision}`;

  useEffect(() => {
    if (!meId) return;
    let alive = true;
    fetchData<Array<{ nodeId: string; label: string }>>(
      `/api/trees/${treeId}/nodes/${meId}/derived-relationships`,
    )
      .then((list) => alive && setResult({ key, labels: new Map((list ?? []).map((r) => [r.nodeId, r.label])) }))
      .catch(() => alive && setResult({ key, labels: new Map() })); // e.g. not a family tree
    return () => {
      alive = false;
    };
  }, [treeId, meId, key]);

  return result && result.key === key ? result.labels : null;
}
