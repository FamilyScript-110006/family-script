"use client";

import { useEffect, useState } from "react";

import { searchUsers } from "@/lib/tree/connection-api";
import {
  InvitationRequestError,
  inviteEmailToShareTree,
  inviteUserToShareTree,
  resendTreeShareInvitation,
  type ShareTreeRole,
} from "@/lib/tree/invitation-api";
import type { UserSearchResult } from "@/lib/tree/types";

type Props = {
  treeId: string;
};

type InvitationTarget =
  | { userId: string; label: string }
  | { email: string; label: string };

const MIN_CHARS = 2;
const DEBOUNCE_MS = 300;
const EMAIL_RE = /^\S+@\S+\.\S+$/;

const inputCls =
  "w-full rounded-xl border border-white/12 bg-white/[0.05] px-4 py-3 text-[14px] text-soft-ivory outline-none placeholder:text-soft-ivory/35 focus:border-[#b4506f]";

function SearchResult({
  user,
  selected,
  onSelect,
}: {
  user: UserSearchResult;
  selected: boolean;
  onSelect: () => void;
}) {
  const subtitle = [
    user.city,
    user.mutualRelatives > 0
      ? `${user.mutualRelatives} ${user.mutualRelatives === 1 ? "relative" : "relatives"} in common`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onSelect}
      className={`flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors ${
        selected
          ? "border-[#b4506f] bg-[#4a1230]/60"
          : "border-white/12 bg-white/[0.03] hover:bg-white/[0.07]"
      }`}
    >
      {user.avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={user.avatarUrl}
          alt=""
          className="h-9 w-9 rounded-full object-cover"
        />
      ) : (
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#5a1b3a] text-sm text-white">
          {user.name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-semibold">
          {user.name}
        </span>
        {subtitle && (
          <span className="block truncate text-[12px] text-soft-ivory/55">
            {subtitle}
          </span>
        )}
      </span>
      {selected && (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="m5 12 4 4L19 6" />
        </svg>
      )}
    </button>
  );
}

export default function ShareTreeInvitationPanel({ treeId }: Props) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [searchedTerm, setSearchedTerm] = useState("");
  const [searchStatus, setSearchStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [role, setRole] = useState<ShareTreeRole>("VIEWER");
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sentRole, setSentRole] = useState<ShareTreeRole>("VIEWER");
  const [inviteLabel, setInviteLabel] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [retryInvitationId, setRetryInvitationId] = useState<string | null>(
    null,
  );

  const term = query.trim();

  useEffect(() => {
    if (term.length < MIN_CHARS) return;

    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchStatus("loading");
      setSearchedTerm(term);
      setSearchError(null);
      void searchUsers(term, controller.signal)
        .then((users) => {
          if (controller.signal.aborted) return;
          setResults(users);
          setSearchStatus("ready");
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted) return;
          setResults([]);
          setSearchError(
            error instanceof Error ? error.message : "Search failed.",
          );
          setSearchStatus("error");
        });
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term]);

  const matchingResults = searchedTerm === term ? results : [];
  const selectedUser =
    matchingResults.find((user) => user.id === selectedUserId) ?? null;
  const canInviteByEmail =
    searchedTerm === term &&
    searchStatus === "ready" &&
    matchingResults.length === 0 &&
    EMAIL_RE.test(term);

  const sendInvitation = async (target: InvitationTarget) => {
    setSending(true);
    setSendError(null);
    setRetryInvitationId(null);
    setInviteLabel(target.label);
    try {
      if ("userId" in target) {
        await inviteUserToShareTree(treeId, target.userId, role);
      } else {
        await inviteEmailToShareTree(treeId, target.email, role);
      }
      setSentTo(target.label);
      setSentRole(role);
    } catch (error) {
      setSendError(
        error instanceof Error
          ? error.message
          : "Could not send the invitation.",
      );
      if (error instanceof InvitationRequestError) {
        setRetryInvitationId(error.invitationId ?? null);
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
      await resendTreeShareInvitation(treeId, retryInvitationId);
      setSentTo(inviteLabel ?? "This person");
      setSentRole(role);
      setRetryInvitationId(null);
    } catch (error) {
      setSendError(
        error instanceof Error
          ? error.message
          : "Could not resend the invitation.",
      );
    } finally {
      setSending(false);
    }
  };

  const startAnotherInvitation = () => {
    setSentTo(null);
    setQuery("");
    setResults([]);
    setSearchedTerm("");
    setSearchStatus("idle");
    setSelectedUserId(null);
    setInviteLabel(null);
    setSendError(null);
    setRetryInvitationId(null);
  };

  return (
    <section className="mb-7 rounded-2xl border border-white/10 bg-white/[0.025] p-5">
      <p className="text-[11px] uppercase tracking-[0.16em] text-soft-ivory/55">
        Share this tree
      </p>
      <h3 className="mt-2 text-[21px] leading-tight">
        Invite someone already on Family Script
      </h3>
      <p className="mt-2 text-[13px] leading-relaxed text-soft-ivory/65">
        They&rsquo;ll receive an email to access this tree. This won&rsquo;t
        merge or change either tree.
      </p>

      {sentTo ? (
        <div className="mt-4" role="status">
          <p className="text-[14px] text-soft-ivory/85">
            Invitation sent to <strong>{sentTo}</strong> as a{" "}
            {sentRole.toLowerCase()}.
          </p>
          <button
            type="button"
            onClick={startAnotherInvitation}
            className="mt-3 text-[13px] underline underline-offset-4"
          >
            Invite someone else
          </button>
        </div>
      ) : (
        <>
          <label
            htmlFor="share-tree-user-search"
            className="mb-2 mt-4 block text-[13px] text-soft-ivory/80"
          >
            Search by name or email
          </label>
          <input
            id="share-tree-user-search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelectedUserId(null);
              setInviteLabel(null);
              setSendError(null);
              setRetryInvitationId(null);
            }}
            maxLength={100}
            autoComplete="off"
            placeholder="Search Family Script members"
            className={inputCls}
          />

          <div
            className="mt-2 max-h-40 space-y-2 overflow-y-auto"
            aria-live="polite"
          >
            {term.length > 0 && term.length < MIN_CHARS && (
              <p className="px-1 py-2 text-[12px] text-soft-ivory/50">
                Enter at least 2 characters.
              </p>
            )}
            {term.length >= MIN_CHARS && searchedTerm !== term && (
              <p className="px-1 py-2 text-[12px] text-soft-ivory/50">
                Waiting to search&hellip;
              </p>
            )}
            {searchedTerm === term && searchStatus === "loading" && (
              <p className="px-1 py-2 text-[12px] text-soft-ivory/50">
                Searching&hellip;
              </p>
            )}
            {searchedTerm === term && searchStatus === "error" && (
              <p role="alert" className="px-1 py-2 text-[12px] text-[#f0a3b8]">
                {searchError}
              </p>
            )}
            {searchedTerm === term &&
              searchStatus === "ready" &&
              matchingResults.length === 0 && (
                <p className="px-1 py-2 text-[12px] text-soft-ivory/55">
                  {EMAIL_RE.test(term)
                    ? "No active member found for this email. You can still invite them by email."
                    : "No Family Script members found."}
                </p>
              )}
            {matchingResults.map((user) => (
              <SearchResult
                key={user.id}
                user={user}
                selected={user.id === selectedUserId}
                onSelect={() => {
                  setSelectedUserId(user.id);
                  setSendError(null);
                  setRetryInvitationId(null);
                }}
              />
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-end gap-3">
            <label className="min-w-[155px] flex-1 text-[12px] text-soft-ivory/65">
              Access level
              <select
                value={role}
                onChange={(event) => {
                  const value = event.currentTarget.value;
                  if (
                    value === "VIEWER" ||
                    value === "CONTRIBUTOR" ||
                    value === "EDITOR"
                  ) {
                    setRole(value);
                  }
                }}
                disabled={sending || !!retryInvitationId}
                className={`${inputCls} mt-1 py-2.5`}
              >
                <option value="VIEWER">Viewer</option>
                <option value="CONTRIBUTOR">Contributor</option>
                <option value="EDITOR">Editor</option>
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                if (selectedUser) {
                  void sendInvitation({
                    userId: selectedUser.id,
                    label: selectedUser.name,
                  });
                } else if (canInviteByEmail) {
                  void sendInvitation({ email: term, label: term });
                }
              }}
              disabled={(!selectedUser && !canInviteByEmail) || sending}
              className="rounded-full bg-[#4a1230] px-5 py-3 text-[13px] text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              {sending
                ? "Sending…"
                : selectedUser
                  ? "Invite to share this tree"
                  : canInviteByEmail
                    ? "Send email invitation"
                    : "Invite to share this tree"}
            </button>
          </div>
          {sendError && (
            <div className="mt-3" role="alert">
              <p className="text-[13px] text-[#f0a3b8]">{sendError}</p>
              {retryInvitationId && (
                <button
                  type="button"
                  onClick={retryDelivery}
                  disabled={sending}
                  className="mt-2 text-[13px] underline underline-offset-4 disabled:opacity-40"
                >
                  Retry email delivery
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
}
