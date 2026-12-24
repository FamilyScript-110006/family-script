"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { FiArrowRight, FiBell, FiRefreshCw } from "react-icons/fi";

type PendingInvitation = {
  id: string;
  token: string;
  kind: "TREE_MEMBER" | "NODE_LINK";
  treeName: string;
  invitedByName: string;
  connectedNodeName: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isPendingInvitation(value: unknown): value is PendingInvitation {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    typeof value.token === "string" &&
    (value.kind === "TREE_MEMBER" || value.kind === "NODE_LINK") &&
    typeof value.treeName === "string" &&
    typeof value.invitedByName === "string" &&
    (typeof value.connectedNodeName === "string" || value.connectedNodeName === null)
  );
}

export default function InvitationInboxButton() {
  const [invitations, setInvitations] = useState<PendingInvitation[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  const fetchInvitations = useCallback(async (): Promise<PendingInvitation[]> => {
    const response = await fetch("/api/trees/invitations", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const message =
        isRecord(json) && typeof json.message === "string"
          ? json.message
          : "Could not load invitations.";
      throw new Error(message);
    }

    const data = isRecord(json) ? json.data : null;
    if (!Array.isArray(data) || !data.every(isPendingInvitation)) {
      throw new Error("Invitation data is unavailable. Try again.");
    }
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    fetchInvitations()
      .then((data) => {
        if (active) {
          setInvitations(data);
          setError(null);
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setError(caught instanceof Error ? caught.message : "Could not load invitations.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchInvitations]);

  const refreshInvitations = () => {
    setLoading(true);
    setError(null);
    fetchInvitations()
      .then(setInvitations)
      .catch((caught: unknown) => {
        setError(caught instanceof Error ? caught.message : "Could not load invitations.");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!open) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const toggleInbox = () => {
    const nextOpen = !open;
    setOpen(nextOpen);
    if (nextOpen) refreshInvitations();
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={
          invitations.length
            ? `Invitations, ${invitations.length} pending`
            : "Invitations"
        }
        aria-expanded={open}
        aria-controls="invitation-inbox"
        onClick={toggleInbox}
        className="relative inline-flex size-10 shrink-0 items-center justify-center rounded-full text-[#241f1a] transition-colors hover:bg-[#8a2145]/8 hover:text-[#8a2145] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8a2145]"
      >
        <FiBell aria-hidden="true" className="size-5" />
        {invitations.length > 0 && (
          <span className="absolute right-0.5 top-0.5 grid min-h-4 min-w-4 place-items-center rounded-full border border-[#fdfcf8] bg-[#8a2145] px-1 text-[9px] font-semibold leading-none text-white">
            {invitations.length > 9 ? "9+" : invitations.length}
          </span>
        )}
      </button>

      {open && (
        <section
          id="invitation-inbox"
          aria-label="Pending invitations"
          className="absolute right-0 top-[calc(100%+0.75rem)] z-[1100] w-[min(22rem,calc(100vw-5rem))] overflow-hidden rounded-xl border border-[#e7dce0] bg-[#fdfcf8] text-[#241f1a] shadow-lg shadow-black/20"
        >
          <header className="flex items-center justify-between border-b border-[#e7dce0] px-4 py-3">
            <h2 className="text-sm font-semibold">Invitations</h2>
            <span className="text-xs text-[#6b5b62]">
              {invitations.length} pending
            </span>
          </header>

          {loading ? (
            <div aria-label="Loading invitations" className="space-y-3 p-4">
              <div className="h-4 w-2/5 animate-pulse rounded bg-[#eadde2]" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-[#eadde2]" />
              <div className="h-9 w-full animate-pulse rounded-lg bg-[#f1e8eb]" />
            </div>
          ) : error ? (
            <div className="p-4">
              <p role="alert" className="text-sm text-[#8a2145]">{error}</p>
              <button
                type="button"
                onClick={refreshInvitations}
                className="mt-3 inline-flex items-center gap-2 rounded-lg border border-[#cbb9c0] px-3 py-2 text-xs font-medium hover:bg-[#f4ecef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8a2145]"
              >
                <FiRefreshCw aria-hidden="true" />
                Try again
              </button>
            </div>
          ) : invitations.length === 0 ? (
            <p className="px-4 py-5 text-sm leading-5 text-[#6b5b62]">
              No pending invitations. Requests to link your profile or join a tree will appear here.
            </p>
          ) : (
            <ul className="max-h-[min(65vh,28rem)] overflow-y-auto divide-y divide-[#e7dce0]">
              {invitations.map((invitation) => (
                <li key={invitation.id}>
                  <Link
                    href={`/invitations/tree/${encodeURIComponent(invitation.token)}`}
                    onClick={() => setOpen(false)}
                    className="block px-4 py-3 transition-colors hover:bg-[#f4ecef] focus-visible:bg-[#f4ecef] focus-visible:outline-none"
                  >
                    <span className="block text-xs font-semibold uppercase tracking-wide text-[#8a2145]">
                      {invitation.kind === "NODE_LINK" ? "Profile link request" : "Tree invitation"}
                    </span>
                    <span className="mt-1 block text-sm font-medium">
                      {invitation.invitedByName}
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-[#6b5b62]">
                      {invitation.kind === "NODE_LINK"
                        ? `Asked to link your profile to ${invitation.treeName}.`
                        : `Invited you to join ${invitation.treeName}.`}
                    </span>
                    {invitation.connectedNodeName && (
                      <span className="mt-1 block truncate text-xs text-[#6b5b62]">
                        Connected to {invitation.connectedNodeName}
                      </span>
                    )}
                    <span className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#6f1735]">
                      Review request
                      <FiArrowRight aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
