"use client";

import { useEffect, useState } from "react";

import {
  resendNodeLinkInvitation,
  searchUsers,
  sendNodeLinkInvitation,
} from "@/lib/tree/connection-api";
import { InvitationRequestError } from "@/lib/tree/invitation-api";
import type { ConnectionRequestPlan } from "@/lib/tree/connection-message";
import type { UserSearchResult } from "@/lib/tree/types";

type Props = {
  treeId: string;
  plan: ConnectionRequestPlan | null;
  connectedName: string | null;
  relationText: string;
};

type ManagedLinks = {
  canManage: boolean;
  canManageHostAccess: boolean;
  shares: Array<{
    id: string;
    treeId: string;
    treeName: string;
    accessLevel: "VIEWER_FULL" | "VIEWER_LIMITED" | "EDITOR" | null;
    maxGenerationDepth: number | null;
    recipients: Array<{ id: string; name: string }>;
    linkedPersonName: string;
  }>;
  hostAccessShares: Array<{
    id: string;
    invitedUserName: string;
    linkedPersonName: string;
    role: "VIEWER" | "EDITOR";
  }>;
  pendingInvitations: Array<{
    id: string;
    invitedUserName: string;
    connectedNodeName: string;
    relation: string | null;
    expiresAt: string;
  }>;
};

const DEBOUNCE_MS = 300;

export default function NodeLinkInvitationPanel({
  treeId,
  plan,
  connectedName,
  relationText,
}: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [searchedTerm, setSearchedTerm] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [treeAccessRole, setTreeAccessRole] = useState<"VIEWER" | "EDITOR">("VIEWER");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [retryInvitationId, setRetryInvitationId] = useState<string | null>(null);
  const [managedLinks, setManagedLinks] = useState<ManagedLinks | null>(null);
  const [shareError, setShareError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingHostId, setRevokingHostId] = useState<string | null>(null);

  const loadManagedLinks = async () => {
    const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/node-links`, {
      credentials: "same-origin",
    });
    const json = await response.json().catch(() => null);
    if (!response.ok) throw new Error(json?.message ?? "Could not load shared tree links.");
    setManagedLinks(json?.data as ManagedLinks);
  };

  useEffect(() => {
    let active = true;
    void fetch(`/api/trees/${encodeURIComponent(treeId)}/node-links`, {
      credentials: "same-origin",
    })
      .then(async (response) => {
        const json = await response.json().catch(() => null);
        if (!response.ok) throw new Error(json?.message ?? "Could not load shared tree links.");
        return json?.data as ManagedLinks;
      })
      .then((data) => active && setManagedLinks(data))
      .catch((caught: unknown) => {
        if (active) {
          setShareError(caught instanceof Error ? caught.message : "Could not load shared tree links.");
        }
      });
    return () => {
      active = false;
    };
  }, [treeId]);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchedTerm(term);
      setStatus("loading");
      setSearchError(null);
      void searchUsers(term, controller.signal)
        .then((users) => {
          if (controller.signal.aborted) return;
          setResults(users);
          setSearchError(null);
          setStatus("ready");
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setResults([]);
          setSearchError(caught instanceof Error ? caught.message : "Could not search users.");
          setStatus("error");
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const visibleResults = searchedTerm === query.trim() ? results : [];
  const visibleStatus =
    query.trim().length < 2 ? "idle" : searchedTerm === query.trim() ? status : "loading";
  const selected = visibleResults.find((user) => user.id === selectedId) ?? null;

  const send = async () => {
    if (!selected || !plan) return;
    setSending(true);
    setSendError(null);
    setRetryInvitationId(null);
    try {
      await sendNodeLinkInvitation(treeId, { userId: selected.id }, plan, treeAccessRole);
      setSentTo(selected.name);
    } catch (caught) {
      setSendError(caught instanceof Error ? caught.message : "Could not send this request.");
      if (caught instanceof InvitationRequestError) {
        setRetryInvitationId(caught.invitationId ?? null);
      }
    } finally {
      setSending(false);
    }
  };

  const retryDelivery = async () => {
    if (!retryInvitationId) return;
    setSending(true);
    setSendError(null);
    try {
      await resendNodeLinkInvitation(treeId, retryInvitationId);
      setSentTo(selected?.name ?? "This person");
      setRetryInvitationId(null);
    } catch (caught) {
      setSendError(caught instanceof Error ? caught.message : "Could not resend this request.");
    } finally {
      setSending(false);
    }
  };

  const revoke = async (invitationId: string) => {
    setRevokingId(invitationId);
    setShareError(null);
    try {
      const response = await fetch(
        `/api/trees/${encodeURIComponent(treeId)}/node-links/${encodeURIComponent(invitationId)}/revoke`,
        { method: "POST", credentials: "same-origin" },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.message ?? "Could not revoke shared tree access.");
      await loadManagedLinks();
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : "Could not revoke shared tree access.");
    } finally {
      setRevokingId(null);
    }
  };

  const revokeHostAccess = async (invitationId: string) => {
    setRevokingHostId(invitationId);
    setShareError(null);
    try {
      const response = await fetch(
        `/api/trees/${encodeURIComponent(treeId)}/node-links/${encodeURIComponent(invitationId)}/revoke-access`,
        { method: "POST", credentials: "same-origin" },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.message ?? "Could not revoke tree access.");
      await loadManagedLinks();
    } catch (caught) {
      setShareError(caught instanceof Error ? caught.message : "Could not revoke tree access.");
    } finally {
      setRevokingHostId(null);
    }
  };

  return (
    <section className="mb-7 rounded-2xl border border-white/10 bg-white/[0.025] p-5">
      <p className="text-[11px] uppercase tracking-[0.16em] text-soft-ivory/55">
        Invite as a person
      </p>
      <h3 className="mb-2 mt-2 text-[22px] leading-tight">Link someone&rsquo;s profile</h3>
      {plan && connectedName ? (
        <p className="mb-4 text-[13px] leading-5 text-soft-ivory/65">
          They&rsquo;ll appear as {relationText} of {connectedName}. They choose whether to share
          their tree, the access level, and who can see it. You choose their access to this tree.
        </p>
      ) : (
        <p className="mb-4 text-[13px] leading-5 text-soft-ivory/65">
          Select a person and relationship in the New person tab before sending a link request.
        </p>
      )}

      {sentTo ? (
        <div role="status" className="rounded-xl border border-emerald-200/20 bg-emerald-950/20 p-4">
          <p className="text-sm text-emerald-100">Request sent to {sentTo}.</p>
          <p className="mt-1 text-xs text-soft-ivory/65">
            Their profile name appears after they approve the request.
          </p>
        </div>
      ) : (
        <>
          <label htmlFor="node-link-search" className="mb-2 block text-[13px] text-soft-ivory/80">
            Find their FamilyScript profile
          </label>
          <input
            id="node-link-search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedId(null);
            }}
            placeholder="Search name or email"
            autoComplete="off"
            className="w-full rounded-xl border border-white/12 bg-white/[0.05] px-4 py-3 text-[16px] text-soft-ivory outline-none placeholder:text-soft-ivory/35 focus:border-[#b4506f]"
          />

          <div className="mt-3 max-h-48 space-y-2 overflow-y-auto">
            {visibleStatus === "loading" && <p className="text-xs text-soft-ivory/55">Searching&hellip;</p>}
            {visibleStatus === "ready" && visibleResults.length === 0 && (
              <p className="text-xs text-soft-ivory/55">No profiles found.</p>
            )}
            {visibleResults.map((user) => (
              <button
                key={user.id}
                type="button"
                aria-pressed={selectedId === user.id}
                onClick={() => setSelectedId(user.id)}
                className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2 text-left text-sm ${
                  selectedId === user.id
                    ? "border-[#b4506f] bg-[#4a1230]/60"
                    : "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]"
                }`}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-[#5a1b3a] text-white">
                  {user.name.charAt(0).toUpperCase()}
                </span>
                <span className="truncate">{user.name}</span>
              </button>
            ))}
          </div>

          {visibleStatus === "error" && searchError && (
            <p role="alert" className="mt-3 text-xs text-[#f0a3b8]">{searchError}</p>
          )}
          {sendError && <p role="alert" className="mt-3 text-xs text-[#f0a3b8]">{sendError}</p>}
          <label className="mt-4 block text-[13px] text-soft-ivory/80">
            Their access to your tree after approval
            <select
              value={treeAccessRole}
              onChange={(event) =>
                setTreeAccessRole(event.target.value === "EDITOR" ? "EDITOR" : "VIEWER")
              }
              className="mt-2 block w-full rounded-xl border border-white/12 bg-[#180a12] px-4 py-3 text-soft-ivory"
            >
              <option value="VIEWER">Viewer — can view, not edit</option>
              <option value="EDITOR">Editor — can view and edit</option>
            </select>
          </label>
          {retryInvitationId && (
            <button
              type="button"
              onClick={() => void retryDelivery()}
              disabled={sending}
              className="mt-3 rounded-full border border-white/20 px-4 py-2 text-xs disabled:opacity-50"
            >
              {sending ? "Sending…" : "Retry email"}
            </button>
          )}
          <button
            type="button"
            onClick={send}
            disabled={!plan || !selected || sending}
            className="mt-4 rounded-full bg-[#4a1230] px-5 py-2.5 text-sm text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? "Sending request…" : "Send link request"}
          </button>
        </>
      )}
      {managedLinks?.canManage && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <h4 className="text-sm font-semibold">Links to your tree</h4>
          {managedLinks.shares.length === 0 ? (
            <p className="mt-2 text-xs text-soft-ivory/55">No active shared-tree links.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {managedLinks.shares.map((share) => (
                <li key={share.id} className="flex items-start justify-between gap-3 rounded-xl border border-white/10 p-3">
                  <span className="min-w-0">
                    <span className="block truncate text-xs">
                      {share.linkedPersonName} · {share.treeName}
                    </span>
                    <span className="mt-1 block text-[11px] text-soft-ivory/55">
                      {share.accessLevel === "VIEWER_LIMITED"
                        ? `Limited to ${share.maxGenerationDepth ?? 0} generations`
                        : share.accessLevel === "EDITOR"
                          ? "Full editor access"
                          : "Full viewer access"}
                      {" · "}
                      {share.recipients.length} recipient{share.recipients.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => void revoke(share.id)}
                    disabled={revokingId === share.id}
                    className="shrink-0 rounded-full border border-white/20 px-3 py-1 text-[11px] text-[#f0a3b8] disabled:opacity-50"
                  >
                    {revokingId === share.id ? "Revoking…" : "Revoke"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {managedLinks?.canManageHostAccess && managedLinks.hostAccessShares.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <h4 className="text-sm font-semibold">People with access to this tree</h4>
          <ul className="mt-2 space-y-2">
            {managedLinks.hostAccessShares.map((share) => (
              <li key={share.id} className="flex items-start justify-between gap-3 border-b border-white/10 py-3 last:border-0">
                <span className="min-w-0">
                  <span className="block truncate text-xs">
                    {share.invitedUserName} · linked as {share.linkedPersonName}
                  </span>
                  <span className="mt-1 block text-[11px] text-soft-ivory/55">
                    {share.role === "EDITOR" ? "Editor access" : "Viewer access"}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void revokeHostAccess(share.id)}
                  disabled={revokingHostId === share.id}
                  className="shrink-0 rounded-full border border-white/20 px-3 py-1 text-[11px] text-[#f0a3b8] disabled:opacity-50"
                >
                  {revokingHostId === share.id ? "Revoking…" : "Revoke"}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {managedLinks?.canManageHostAccess && managedLinks.pendingInvitations.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <h4 className="text-sm font-semibold">Waiting for approval</h4>
          <ul className="mt-2 space-y-2">
            {managedLinks.pendingInvitations.map((invitation) => (
              <li key={invitation.id} className="border-b border-white/10 py-3 last:border-0">
                <p className="text-xs leading-5">
                  <strong>{invitation.invitedUserName}</strong>
                  {" · "}
                  {invitation.relation ?? "person"} of {invitation.connectedNodeName}
                </p>
                <p className="mt-1 text-[11px] text-soft-ivory/55">
                  They must approve from their dashboard before the linked person or shared tree appears.
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
      {shareError && <p role="alert" className="mt-3 text-xs text-[#f0a3b8]">{shareError}</p>}
    </section>
  );
}
