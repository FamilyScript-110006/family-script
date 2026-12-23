"use client";

import InvitationUsername from "./InvitationUsername";

import { useEffect, useState } from "react";

import { searchUsers, sendConnectionRequest } from "@/lib/tree/connection-api";
import type { ConnectionRequestPlan } from "@/lib/tree/connection-message";
import type { UserSearchResult } from "@/lib/tree/types";

type Props = {
  treeId: string;
  /** The relation chosen in step 1, sent along with the request. */
  plan: ConnectionRequestPlan;
  /** e.g. "Ria's child", used in the confirmation. */
  relationText: string;
  /** Back to the relation step. */
  onBack: () => void;
  /** Close the modal after the request was sent. */
  onDone: () => void;
  /**
   * Where "View" goes for a result. There is no public profile route yet, so
   * when this is omitted the View link is not rendered.
   */
  profileHref?: (userId: string) => string;
};

const MIN_CHARS = 2;
const DEBOUNCE_MS = 300;
const EMAIL_RE = /^\S+@\S+\.\S+$/;

const inputCls =
  "futura-medium w-full rounded-xl border border-white/12 bg-white/[0.05] px-4 py-3.5 text-[16px] text-soft-ivory outline-none placeholder:text-soft-ivory/35 focus:border-[#b4506f]";

function ResultAvatar({ user }: { user: UserSearchResult }) {
  return user.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={user.avatarUrl} alt="" className="h-12 w-12 rounded-full object-cover" />
  ) : (
    <span className="grid h-12 w-12 place-items-center rounded-full bg-[#5a1b3a] text-[16px] text-white">
      {user.name.charAt(0).toUpperCase()}
    </span>
  );
}

function subtitle(u: UserSearchResult) {
  const parts: string[] = [];
  if (u.city) parts.push(u.city);
  if (u.mutualRelatives > 0) {
    parts.push(`${u.mutualRelatives} ${u.mutualRelatives === 1 ? "relative" : "relatives"} in common`);
  }
  return parts.join(" · ");
}

export default function ExistingUserTab(props: Props) {
  return (
    <InvitationUsername>
      <InvitationContent {...props} />
    </InvitationUsername>
  );
}

function InvitationContent({ treeId, plan, relationText, onBack, onDone, profileHref }: Props) {
  const [view, setView] = useState<"search" | "email" | "sent">("search");

  // search
  const [q, setQ] = useState("");
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [status, setStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // email fallback
  const [email, setEmail] = useState("");

  // sending
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState("");

  // Debounced search. Each keystroke cancels the previous timer AND request.
  useEffect(() => {
    const term = q.trim();
    if (term.length < MIN_CHARS) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const found = await searchUsers(term, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setResults(found);
        setSearchError(null);
        setStatus("ready");
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setResults([]);
        setSearchError(e instanceof Error ? e.message : "Search failed.");
        setStatus("error");
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q]);

  // A selection that is no longer in the results can't be sent.
  const selected = results.find((r) => r.id === selectedId) ?? null;

  const send = async (target: { userId: string } | { email: string }, label: string) => {
    setSending(true);
    setSendError(null);
    try {
      await sendConnectionRequest(treeId, target, plan);
      setSentTo(label);
      setView("sent");
    } catch (e) {
      setSendError(e instanceof Error ? e.message : "Couldn't send. Please try again.");
    } finally {
      setSending(false);
    }
  };

  /* ------------------------------------------------------------------ sent */
  if (view === "sent") {
    return (
      <div className="py-6" role="status">
        <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">All set</p>
        <h2 id="add-person-title" className="mb-4 mt-3 text-[38px] leading-tight">
          Request sent.
        </h2>
        <p className="max-w-[560px] text-[16px] text-soft-ivory/75">
          {sentTo} will be added as {relationText} once they accept.
        </p>
        <div className="mt-10 flex justify-end border-t border-white/10 pt-6">
          <button
            type="button"
            onClick={onDone}
            className="rounded-full bg-[#4a1230] px-7 py-3.5 text-[16px] text-white"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  const footer = (primary: { label: string; disabled: boolean; run: () => void }, back: () => void) => (
    <div className="mt-6 flex items-center justify-end gap-3 border-t border-white/10 pt-6">
      <button
        type="button"
        onClick={back}
        disabled={sending}
        className="rounded-full border border-white/20 px-6 py-3 text-[16px] disabled:opacity-40"
      >
        Back
      </button>
      <button
        type="button"
        onClick={primary.run}
        disabled={primary.disabled || sending}
        className="rounded-full bg-[#4a1230] px-7 py-3.5 text-[16px] text-white disabled:opacity-40"
      >
        {sending ? "Sending…" : primary.label}
      </button>
    </div>
  );

  /* ----------------------------------------------------------------- email */
  if (view === "email") {
    const valid = EMAIL_RE.test(email.trim());
    return (
      <>
        <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">Bring them in</p>
        <h2 id="add-person-title" className="mb-3 mt-3 text-[38px] leading-tight">
          Invite them by email.
        </h2>
        <p className="mb-5 text-[16px] text-soft-ivory/75">
          They&rsquo;ll get a link. When they join and accept, they&rsquo;re added as {relationText}.
        </p>
        <label htmlFor="ap-invite-email" className="mb-2 block text-[14px] text-soft-ivory/85">
          Their email
        </label>
        <input
          id="ap-invite-email"
          type="email"
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && valid && !sending && send({ email }, email.trim())}
          placeholder="asha@example.com"
          className={inputCls}
        />
        {sendError && (
          <p role="alert" className="mt-4 text-[14px] text-[#f0a3b8]">
            {sendError}
          </p>
        )}
        {footer(
          { label: "Send invite", disabled: !valid, run: () => send({ email }, email.trim()) },
          () => {
            setSendError(null);
            setView("search");
          },
        )}
      </>
    );
  }

  /* ---------------------------------------------------------------- search */
  const term = q.trim();
  return (
    <>
      <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">Find their existing tree</p>
      <h2 id="add-person-title" className="mb-3 mt-3 text-[38px] leading-tight">
        Are they already here?
      </h2>
      <label htmlFor="ap-user-search" className="mb-3 block text-[15px] text-soft-ivory/80">
        Search by name, email or FS ID
      </label>
      <input
        id="ap-user-search"
        autoFocus
        value={q}
        onChange={(e) => {
          const value = e.target.value;
          setQ(value);
          setSelectedId(null);
          setResults([]);
          setSearchError(null);
          setStatus(value.trim().length < MIN_CHARS ? "idle" : "loading");
        }}
        maxLength={100}
        placeholder="Asha, asha@example.com, or FS-2048"
        autoComplete="off"
        className={`${inputCls} border-[#b4506f]/70`}
      />

      <div className="mt-4 min-h-[72px]" aria-live="polite">
        {status === "loading" && <p className="px-1 py-3 text-[14px] text-soft-ivory/55">Searching&hellip;</p>}
        {status === "error" && (
          <p role="alert" className="px-1 py-3 text-[14px] text-[#f0a3b8]">
            {searchError}
          </p>
        )}
        {status === "ready" && results.length === 0 && (
          <p className="px-1 py-3 text-[14px] text-soft-ivory/60">
            No one found for &ldquo;{term}&rdquo;. Check the spelling, or invite them below.
          </p>
        )}
        {status === "idle" && term.length > 0 && term.length < MIN_CHARS && (
          <p className="px-1 py-3 text-[14px] text-soft-ivory/45">Keep typing&hellip;</p>
        )}

        {results.length > 0 && (
          <ul role="radiogroup" aria-label="People on Family Script" className="space-y-3">
            {results.map((u) => {
              const active = u.id === selectedId;
              const sub = subtitle(u);
              return (
                <li key={u.id} className="relative">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => {
                      setSelectedId(u.id);
                      setSendError(null);
                    }}
                    className={`flex w-full items-center gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors ${
                      active
                        ? "border-[#b4506f] bg-[#4a1230]/60"
                        : "border-white/12 bg-white/[0.03] hover:bg-white/[0.07]"
                    }`}
                  >
                    <ResultAvatar user={u} />
                    <span className="flex-1">
                      <span className="block text-[17px] font-semibold">{u.name}</span>
                      {sub && <span className="block text-[13px] text-soft-ivory/55">{sub}</span>}
                    </span>
                    {/* spacer so the absolutely placed View link never overlaps the text */}
                    {profileHref && <span className="w-12" aria-hidden />}
                  </button>
                  {profileHref && (
                    <a
                      href={profileHref(u.id)}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`View ${u.name}`}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-[13px] text-soft-ivory/70 underline-offset-4 hover:underline"
                    >
                      View
                    </a>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          setSendError(null);
          setView("email");
        }}
        className="mt-3 text-[15px] underline underline-offset-4"
      >
        Can&rsquo;t find them? Invite them
      </button>

      {sendError && (
        <p role="alert" className="mt-4 text-[14px] text-[#f0a3b8]">
          {sendError}
        </p>
      )}

      {footer(
        {
          label: "Send connection request",
          disabled: !selected,
          run: () => selected && send({ userId: selected.id }, selected.name),
        },
        onBack,
      )}
    </>
  );
}
