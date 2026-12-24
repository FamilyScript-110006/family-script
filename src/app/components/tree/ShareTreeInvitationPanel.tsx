"use client";

import InvitationUsername from "./InvitationUsername";

import { useEffect, useId, useState } from "react";

import { FiSearch } from "react-icons/fi";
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
  onInvited?: () => void;
  compact?: {
    onClose: () => void;
    onSending: (busy: boolean) => void;
    onTreeName: (name: string) => void;
  };
};

const roles = {
  VIEWER: "Viewer",
  CONTRIBUTOR: "Contributor",
  EDITOR: "Memory Keeper",
};
type AccessPerson = {
  id: string;
  invitedUserId?: string;
  name: string;
  email: string | null;
  avatarUrl?: string | null;
  role: ShareTreeRole | "ADMIN" | "OWNER";
  pending?: boolean;
};
type Access = { name: string; userId: string; people: AccessPerson[] };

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

export default function ShareTreeInvitationPanel(props: Props) {
  return (
    <InvitationUsername titleId={props.compact ? "invite-person-title" : undefined}>
      <InvitationContent {...props} />
    </InvitationUsername>
  );
}

function InvitationContent({
  treeId,
  onInvited,
  compact,
}: Props) {
  const inputId = useId();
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

  const [access, setAccess] = useState<Access | null>(null);
  const [accessError, setAccessError] = useState("");
  const onTreeName = compact?.onTreeName;
  useEffect(() => {
    if (!onTreeName) return;
    const controller = new AbortController();
    async function load() {
      const response = await fetch(
        "/api/trees/access?treeId=" + encodeURIComponent(treeId),
        {
          signal: controller.signal,
          cache: "no-store",
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.message || "Could not load tree access.");
      if (controller.signal.aborted) return;
      setAccess(result.data);
      onTreeName?.(result.data.name);
    }
    load().catch((error) => {
      if (!controller.signal.aborted) setAccessError(error.message);
    });
    return () => controller.abort();
  }, [treeId, onTreeName, sentTo]);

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
    compact?.onSending(true);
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
      onInvited?.();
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
      compact?.onSending(false);
      setSending(false);
    }
  };

  const retryDelivery = async () => {
    if (!retryInvitationId) return;
    compact?.onSending(true);
    setSending(true);
    setSendError(null);
    try {
      await resendTreeShareInvitation(treeId, retryInvitationId);
      onInvited?.();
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
      compact?.onSending(false);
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

  if (compact) {
    const searching = term.length >= MIN_CHARS;
    const members = access?.people.filter((p) => p.id !== access.userId) ?? [];
    const known = members.filter(
      (p) =>
        !searching ||
        p.name.toLowerCase().includes(term.toLowerCase()) ||
        p.email?.toLowerCase() === term.toLowerCase(),
    );
    const candidates = matchingResults.filter(
      (user) =>
        !members.some(
          (p) =>
            p.id === user.id ||
            p.invitedUserId === user.id ||
            (p.email && p.email.toLowerCase() === term.toLowerCase()),
        ),
    );
    const email = canInviteByEmail && !known.length;
    const rows = [
      ...candidates.map((user) => ({
        id: user.id,
        name: user.name,
        avatarUrl: user.avatarUrl,
        status: "",
        detail:
          [
            user.city,
            user.mutualRelatives
              ? user.mutualRelatives + " relatives in common"
              : "",
          ]
            .filter(Boolean)
            .join(" · ") || "Family Script",
      })),
      ...(email
        ? [
            {
              id: term,
              name: term,
              detail: "Invite by email",
              avatarUrl: null,
              status: "",
            },
          ]
        : []),
      ...known.map((p) => ({
        id: p.id,
        name: p.name,
        avatarUrl: p.avatarUrl,
        detail: p.email || "Family Script",
        status: p.pending
          ? "Pending"
          : p.role === "ADMIN"
            ? "Admin"
            : p.role === "OWNER"
              ? "Owner"
              : roles[p.role],
      })),
    ];
    const target =
      email && selectedUserId === term
        ? { email: term, label: term }
        : selectedUser && candidates.some((p) => p.id === selectedUser.id)
          ? { userId: selectedUser.id, label: selectedUser.name }
          : null;
    const waiting =
      searching && (searchedTerm !== term || searchStatus === "loading");
    return (
      <section className="flex min-h-[338px] flex-col sm:h-[402px]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2
              id="invite-person-title"
              className="text-[28px] leading-tight text-white sm:text-[34px]"
            >
              Are they already here?
            </h2>
            <p className="mt-1 text-sm text-soft-ivory/75">
              They’ll get a link to join. You choose what they can do.
            </p>
          </div>
        </div>
        <label className="block text-sm" htmlFor={inputId}>
          Search by name, email or username
        </label>
        <div className="relative mt-1.5">
          <FiSearch
            aria-hidden
            className="absolute left-4 top-1/2 -translate-y-1/2 text-white/65"
          />
          <input
            type="search"
            id={inputId}
            maxLength={100}
            value={query}
            disabled={sending || !!retryInvitationId}
            placeholder="Enter a name, email or @username"
            onChange={(e) => {
              setQuery(e.target.value);
              setRole("VIEWER");
              setSelectedUserId(null);
              setSendError(null);
              setSentTo(null);
            }}
            className="h-12 w-full rounded-xl border border-white/20 bg-black/15 pl-11 pr-4 text-sm outline-none placeholder:text-white/55 focus:border-[#b4506f]"
          />
        </div>
        <div className="mt-3 flex min-h-0 flex-1 flex-col border-t border-white/10 pt-2">
          <h3 className="truncate text-sm">
            {searching
              ? "Search results"
              : "People in " + (access?.name || "this tree")}
          </h3>
          {email && <p role="status" className="py-3 text-sm text-[#f4c5d5]">This email is not on Family Script yet. Choose an access level to invite them.</p>}
          <div
            className="fs-scroll max-h-40 flex-1 divide-y divide-white/10 overflow-y-auto overscroll-contain pr-1"
            aria-busy={waiting}
          >
            {rows.map((row) => (
              <div key={row.id} className="flex items-center gap-3 py-2">
                {row.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={row.avatarUrl}
                    alt=""
                    className="size-9 shrink-0 rounded-full object-cover"
                  />
                ) : (
                  <span className="grid size-9 shrink-0 place-items-center rounded-full border border-white/15 bg-[#40182b] text-xs">
                    {row.name
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((word) => word[0])
                      .join("")
                      .toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1 text-sm">
                  <p className="truncate">{row.name}</p>
                  <p className="truncate text-xs text-white/60">{row.detail}</p>
                </div>
                {row.status ? (
                  <span className="text-xs text-white/75">{row.status}</span>
                ) : (
                  <select
                    aria-label={"Invite " + row.name + " as"}
                    value={selectedUserId === row.id ? role : ""}
                    disabled={sending || !!retryInvitationId || !access}
                    onChange={(e) => {
                      setSelectedUserId(e.target.value ? row.id : null);
                      if (e.target.value)
                        setRole(e.target.value as ShareTreeRole);
                      setSendError(null);
                      setSentTo(null);
                    }}
                    className="w-32 rounded-lg border border-white/20 bg-[#341c27] px-2 py-2 text-xs focus:border-[#b4506f]"
                  >
                    <option value="">Invite as</option>
                    {Object.entries(roles).map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ))}
            {!rows.length && (
              <p role="status" className="py-3 text-sm text-white/60">
                {accessError ||
                  (!access || waiting
                    ? "Loading…"
                    : !searching
                      ? "Search for someone to invite to your tree."
                      : searchError ||
                        "No matches. Try their full email address.")}
              </p>
            )}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-3 border-t border-white/10 pt-3 text-sm">
          <button
            type="button"
            className="shrink-0 underline underline-offset-4"
            disabled={sending}
            onClick={compact.onClose}
          >
            Skip for now
          </button>
          <p
            role="status"
            className="min-w-0 break-words text-center text-xs text-white/65"
          >
            {sendError ||
              (sentTo
                ? "Invitation sent to " + sentTo
                : sending
                  ? "Sending…"
                  : target
                    ? "Invite as " + roles[role]
                    : "Preview · no messages sent")}
          </p>
          {sentTo ? (
            <button
              type="button"
              className="shrink-0 rounded-full bg-[#590827] px-5 py-3"
              onClick={startAnotherInvitation}
            >
              Invite another
            </button>
          ) : (
            <button
              type="button"
              disabled={sending || (!target && !retryInvitationId)}
              onClick={() =>
                retryInvitationId
                  ? void retryDelivery()
                  : target && void sendInvitation(target)
              }
              className="shrink-0 rounded-full bg-[#590827] px-6 py-3 font-semibold text-white hover:bg-[#741136] disabled:opacity-40"
            >
              {retryInvitationId ? "Retry" : "Invite"}
            </button>
          )}
        </div>
      </section>
    );
  }
  return (
    <section
      className={
        onInvited
          ? "pb-4"
          : "rounded-2xl border border-white/10 bg-white/[0.025] p-4"
      }
    >
      {!onInvited && (
        <>
          <h3 className="text-lg">Invite someone to this tree</h3>
          <p className="mt-1 text-sm text-soft-ivory/70">
            Email an access link without merging trees.
          </p>
        </>
      )}
      {sentTo ? (
        <div className="mt-4" role="status">
          <p className="text-[14px] text-soft-ivory/85">
            Invitation sent to <strong>{sentTo}</strong> as a{" "}
            {onInvited && sentRole === "EDITOR"
              ? "Memory Keeper"
              : sentRole.toLowerCase()}
            .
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
            htmlFor={inputId}
            className="mb-2 mt-4 block text-[13px] text-soft-ivory/80"
          >
            {onInvited
              ? "Who would you like to invite?"
              : "Search by name or email"}
          </label>
          <div className="relative">
            {onInvited && (
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-white/60" />
            )}
            <input
              id={inputId}
              disabled={sending}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setRole("VIEWER");
                setSelectedUserId(null);
                setInviteLabel(null);
                setSendError(null);
                setRetryInvitationId(null);
              }}
              maxLength={100}
              autoComplete="off"
              placeholder={
                onInvited
                  ? "Add a name or email address"
                  : "Search Family Script members"
              }
              className={
                onInvited
                  ? "h-12 w-full rounded-xl border border-white/20 bg-[#21131a] pl-10 pr-3 text-sm placeholder:text-white/65"
                  : inputCls
              }
            />
          </div>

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
                    ? "This email is not on Family Script yet. Choose an access level to send a sign-in link."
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

          {term.length > 0 && (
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
                  <option value="EDITOR">
                    Memory Keeper
                  </option>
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
                disabled={
                  (!selectedUser && !canInviteByEmail) ||
                  sending ||
                  !!retryInvitationId
                }
                className="rounded-full bg-[#4a1230] px-5 py-3 text-[13px] text-white disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending
                  ? "Sending…"
                  : selectedUser
                    ? "Invite to share this tree"
                    : canInviteByEmail
                      ? "Invite"
                      : "Invite to share this tree"}
              </button>
            </div>
          )}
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
