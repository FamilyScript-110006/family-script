"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { FiGitBranch, FiLock, FiX } from "react-icons/fi";
import ShareTreeInvitationPanel from "./ShareTreeInvitationPanel";
import { resendTreeShareInvitation } from "@/lib/tree/invitation-api";
import { resendNodeLinkInvitation } from "@/lib/tree/connection-api";

const roles = {
  VIEWER: "Viewer",
  CONTRIBUTOR: "Contributor",
  EDITOR: "Memory Keeper",
};
type Person = {
  id: string;
  name: string;
  email: string | null;
  avatarUrl?: string | null;
  role: keyof typeof roles | "OWNER" | "ADMIN";
  pending?: boolean;
  kind?: "TREE_MEMBER" | "NODE_LINK";
};
type Access = { id: string; name: string; userId: string; people: Person[] };

export default function InviteButton({ treeId }: { treeId?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className="futura-medium h-11 shrink-0 cursor-pointer rounded-full border border-[#61132f] bg-[#fffdf8] px-4 text-xs text-[#61132f] hover:bg-[#f8e7ec] max-sm:px-3"
      >
        Invite
      </button>
      {open &&
        createPortal(
          <InviteDialog
            treeId={
              treeId ??
              new URLSearchParams(window.location.search).get("treeId")
            }
            close={() => setOpen(false)}
          />,
          document.body,
        )}
    </>
  );
}

function InviteDialog({
  treeId,
  close,
}: {
  treeId: string | null;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [access, setAccess] = useState<Access | null>(null);
  const [revision, setRevision] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [setup, setSetup] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [resending, setResending] = useState<string | null>(null);
  const [resent, setResent] = useState<string | null>(null);
  const activeId = useRef(treeId);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      node.close();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const query = activeId.current
      ? "?treeId=" + encodeURIComponent(activeId.current)
      : "";
    async function load() {
      try {
        const response = await fetch("/api/trees/access" + query, {
          signal: controller.signal,
          cache: "no-store",
        });
        const result = await response.json();
        if (controller.signal.aborted) return;
        if (!response.ok) {
          setSetup(response.status === 404);
          setAccess(null);
          setError(result.message);
          return;
        }
        setError("");
        activeId.current = result.data.id;
        setAccess(result.data);
      } catch {
        if (!controller.signal.aborted)
          setError("Could not load tree access. Please try again.");
      }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  async function resend(person: Person) {
    if (!access || resending || saving) return;
    setResending(person.id);
    setResent(null);
    setError("");
    setNotice("");
    try {
      const send = person.kind === "NODE_LINK" ? resendNodeLinkInvitation : resendTreeShareInvitation;
      await send(access.id, person.id);
      setResent(person.id);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not resend the invitation.");
    } finally {
      setResending(null);
    }
  }

  async function changeRole(person: Person, role: string) {
    setResent(null);
    if (!access) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const url = person.pending
        ? "/api/trees/access"
        : "/api/trees/" +
          encodeURIComponent(access.id) +
          "/contributors/" +
          encodeURIComponent(person.id);
      const response = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          person.pending
            ? { treeId: access.id, invitationId: person.id, role }
            : { role },
        ),
      });
      if (!response.ok) {
        const result = await response.json();
        setError(result.message ?? "Could not change access.");
        return;
      }
      setNotice("Access updated.");
      setRevision((n) => n + 1);
    } catch {
      setError("Could not change access. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function copyLink() {
    if (!access) return;
    try {
      await navigator.clipboard.writeText(
        new URL(
          "/tree?treeId=" + encodeURIComponent(access.id),
          location.origin,
        ).href,
      );
      setNotice("Tree link copied.");
    } catch {
      setNotice("Could not copy the link.");
    }
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="invite-title"
      onCancel={close}
      className="futura-light fixed inset-0 m-auto max-h-[94dvh] w-[560px] max-w-[96vw] overflow-hidden rounded-[20px] border border-white/10 bg-[#302026] text-[13px] text-[#fffaf5] shadow-2xl backdrop:bg-black/65 [color-scheme:dark]"
    >
      <div className="flex max-h-[93dvh] flex-col">
        <header className="relative border-b border-white/10 px-4 py-4 sm:px-6 sm:py-5">
          <p className="futura-medium flex items-center gap-2 pr-9 text-[11px] uppercase tracking-[.16em] text-white/80">
            <FiGitBranch />
            <span className="truncate">{access?.name ?? "Family tree"}</span>
          </p>
          <button
            type="button"
            aria-label="Close invitations"
            onClick={close}
            className="absolute right-4 top-4 rounded-full p-2 hover:bg-white/10"
          >
            <FiX size={18} />
          </button>
          <h2 id="invite-title" className="futura-medium mt-2 text-2xl">
            Invite family to your tree
          </h2>
          <p className="mt-1 text-white/75">
            They&rsquo;ll get a link to join. You choose what they can do.
          </p>
        </header>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-4 sm:px-6">
          {!access && !error && (
            <p className="py-6" role="status">
              Loading tree access…
            </p>
          )}
          {setup && (
            <Link
              className="block py-5 underline"
              href="/onboarding"
              onClick={close}
            >
              Set up your tree
            </Link>
          )}
          {access && (
            <>
              <ShareTreeInvitationPanel
                treeId={access.id}
                onInvited={() => {
                  setExpanded(true);
                  setRevision((n) => n + 1);
                }}
              />
              <section className="border-y border-white/10 py-3">
                <h3 className="futura-medium mb-1 text-[15px]">
                  People with access{" "}
                  <span className="ml-1 text-xs text-white/65">
                    {access.people.length}
                  </span>
                </h3>
                {(expanded ? access.people : access.people.slice(0, 4)).map(
                  (person) => (
                    <div
                      key={person.id}
                      className="flex min-h-[52px] items-center gap-2 border-b border-white/10 py-1"
                    >
                      {person.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          alt=""
                          src={person.avatarUrl}
                          className="size-9 shrink-0 rounded-full object-cover max-sm:hidden"
                        />
                      ) : (
                        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#66424f] uppercase max-sm:hidden">
                          {person.name[0]}
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate">
                          {person.name}
                          {person.id === access.userId && " (you)"}
                        </p>
                        {person.email !== person.name && (
                          <p className="truncate text-xs text-white/70">
                            {person.email}
                          </p>
                        )}
                        {person.pending && person.email && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs">
                            <button
                              type="button"
                              aria-label={"Resend email to " + person.email}
                              disabled={saving || !!resending}
                              onClick={() => void resend(person)}
                              className="cursor-pointer py-1 text-[#f4c5d5] underline underline-offset-4 hover:text-white disabled:cursor-wait disabled:opacity-60"
                            >
                              {resending === person.id ? "Sending…" : "Resend email"}
                            </button>
                            {resent === person.id && <span role="status">Email sent</span>}
                          </div>
                        )}
                      </div>
                      {person.pending && (
                        <span className="rounded-full bg-stone-200 px-2 py-0.5 text-[11px] text-stone-900">
                          Pending
                        </span>
                      )}
                      {person.role === "OWNER" ? (
                        "Owner"
                      ) : person.role === "ADMIN" ? (
                        "Admin"
                      ) : (
                        <select
                          aria-label={"Access for " + person.name}
                          value={person.role}
                          disabled={saving || !!resending}
                          onChange={(e) =>
                            void changeRole(person, e.target.value)
                          }
                          className="h-10 w-[132px] rounded-lg border border-white/20 bg-[#392a30] px-2 max-sm:w-[108px] max-sm:px-1 max-sm:text-xs"
                        >
                          {Object.entries(roles).map(([value, label]) => (
                            <option key={value} value={value}>
                              {label}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  ),
                )}
                {access.people.length > 4 && (
                  <button
                    type="button"
                    className="mt-3 underline underline-offset-4"
                    onClick={() => setExpanded(!expanded)}
                  >
                    {expanded
                      ? "Show less"
                      : "Show all " + access.people.length}
                  </button>
                )}
              </section>
              <section className="py-3">
                <h3 className="futura-medium text-[15px]">General access</h3>
                <div className="mt-2 flex items-center gap-3">
                  <span className="rounded-full bg-white/10 p-3">
                    <FiLock />
                  </span>
                  <div>
                    <p className="w-48 rounded-lg border border-white/20 bg-white/5 px-3 py-2.5">
                      Restricted
                    </p>
                    <p className="mt-1 text-xs text-white/75">
                      Only members can open the copied link. Invitees must
                      accept their email first.
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>
        {error && (
          <p role="alert" className="px-6 py-3 text-rose-200">
            {error}
          </p>
        )}
        <footer className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-3 sm:px-6">
          <button
            type="button"
            disabled={!access}
            onClick={copyLink}
            className="shrink-0 rounded-full border border-white/25 px-5 py-3 hover:bg-white/10 disabled:opacity-40"
          >
            Copy link
          </button>
          <span role="status" className="text-center text-xs text-white/70">
            {saving ? "Saving…" : notice}
          </span>
          <button
            type="button"
            disabled={saving}
            onClick={close}
            className="rounded-full bg-[#621635] px-6 py-3 hover:bg-[#801d46]"
          >
            Done
          </button>
        </footer>
      </div>
    </dialog>
  );
}
