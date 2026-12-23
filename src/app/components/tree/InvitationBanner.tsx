"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FiBell, FiCheckCircle, FiX, FiXCircle } from "react-icons/fi";

const roles = { VIEWER: "Viewer", EDITOR: "Memory Keeper", CONTRIBUTOR: "Contributor", ADMIN: "Admin" };
type Invite = {
  id: string;
  inviter: string;
  treeName: string;
  role: keyof typeof roles;
  people: number;
  generations: number;
  image: string | null;
  expiresAt: string;
};
const endpoint = "/api/trees/invitations";

export default function InvitationBanner({
  onboarding = false,
  hidden = false,
}: {
  onboarding?: boolean;
  hidden?: boolean;
}) {
  const router = useRouter();
  const [items, setItems] = useState<Invite[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState("");
  const [showEmpty, setShowEmpty] = useState(false);
  const [reload, setReload] = useState(0);
  const [failed, setFailed] = useState(false);

  const current = items.find((item) => !dismissed.includes(item.id));

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;

      try {
        const response = await fetch(endpoint, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const { data } = (await response.json()) as { data: Invite[] };
        if (controller.signal.aborted) return;
        setFailed(false);
        setItems(data);
        setDismissed(
          data
            .filter((item) => {
              try {
                return sessionStorage.getItem("invite-hidden:" + item.id) === item.expiresAt;
              } catch {
                return false;
              }
            })
            .map((item) => item.id),
        );
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        pending = false;
      }
    }
    void refresh();
    const timer = window.setInterval(refresh, 45000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [busy, reload]);

  function dismiss(item: Invite) {
    try {
      sessionStorage.setItem("invite-hidden:" + item.id, item.expiresAt);
    } catch {}
    setDismissed((previous) => [...previous, item.id]);
    setError("");
    setShowEmpty(false);
  }

  function reopen() {
    for (const item of items) {
      try {
        sessionStorage.removeItem("invite-hidden:" + item.id);
      } catch {}
    }
    setDismissed([]);
    setShowEmpty(!items.length && !showEmpty);
    setReload((value) => value + 1);
  }

  async function respond(action: "accept" | "decline") {
    if (!current || busy) return;
    setBusy(action);
    setError("");
    setShowEmpty(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invitationId: current.id, action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not update this invitation.");
      setItems((old) => old.filter((i) => i.id !== current.id));
      if (action === "accept") router.push("/tree?connect=1&treeId=" + encodeURIComponent(result.data.treeId));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Please try again.");
    } finally {
      setBusy(null);
    }
  }

  const position = onboarding ? "fixed right-3 top-3 z-[2100]" : "relative";
  const banner =
    "fixed right-3 sm:right-5 " +
    (onboarding ? "top-3 z-[2101]" : "top-20 z-[1050]") +
    " futura-medium rounded-[20px] border border-white/10 bg-[#30101f] text-[#fffaf4] shadow-[0_12px_35px_rgba(0,0,0,.32)]";
  return (
    <>
      {(!onboarding || (items.length > 0 && !current)) && (
        <button
          type="button"
          disabled={!!busy}
          onClick={reopen}
          aria-label={"Notifications, " + items.length + " pending invitations"}
          className={
            position +
            " inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#4a0626] hover:bg-black/5 " +
            (onboarding ? "bg-white" : "")
          }
        >
          <FiBell size={20} />
          {items.length > 0 && (
            <span className="absolute top-0 right-0 grid min-w-4 h-4 place-items-center rounded-full bg-[#540625] px-1 text-[10px] text-white">
              {items.length}
            </span>
          )}
        </button>
      )}
      {!hidden && current && (
        <section
          key={current.id}
          aria-label="Family tree invitation"
          aria-live="polite"
          className={banner + " w-[min(760px,calc(100vw-1.5rem))] px-4 py-3 sm:max-w-[calc(100vw-6rem)]"}
        >
          <div className="flex flex-wrap items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={current.image || "/favicon/logo.png"}
              alt=""
              referrerPolicy="no-referrer"
              onError={(e) => {
                if (!e.currentTarget.src.endsWith("/favicon/logo.png"))
                  e.currentTarget.src = "/favicon/logo.png";
              }}
              className="size-11 shrink-0 rounded-full border border-[#cbab78] bg-[#4a0626] object-cover"
            />
            <div className="min-w-0 flex-1 pr-7 sm:pr-0">
              <p className="text-[14px] leading-5 [overflow-wrap:anywhere]">
                {current.inviter} invited you to {current.treeName} as {roles[current.role]}.
              </p>
              <p className="mt-0.5 text-[12px] text-white/65">
                {current.people} {current.people === 1 ? "person" : "people"} &middot; {current.generations}{" "}
                {current.generations === 1 ? "generation" : "generations"}
              </p>
            </div>
            <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => respond("accept")}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-[#913154] bg-[#51051f] px-5 py-2 text-xs hover:bg-[#751735] active:scale-95 disabled:opacity-60"
              >
                <FiCheckCircle />
                {busy === "accept" ? "Joining…" : "Accept"}
              </button>
              <button
                type="button"
                disabled={!!busy}
                onClick={() => respond("decline")}
                className="flex cursor-pointer items-center gap-2 rounded-full border border-white/15 bg-white/10 px-5 py-2 text-xs hover:bg-white/20 active:scale-95 disabled:opacity-60"
              >
                <FiXCircle />
                {busy === "decline" ? "Declining…" : "Decline"}
              </button>
              <button
                type="button"
                aria-label="Dismiss invitation for now"
                disabled={!!busy}
                onClick={() => dismiss(current)}
                className="cursor-pointer rounded-full p-1 hover:bg-white/10 max-sm:absolute max-sm:top-3 max-sm:right-3"
              >
                <FiX size={18} />
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-sm text-rose-200">
              {error}
            </p>
          )}
        </section>
      )}
      {!hidden && !current && showEmpty && (
        <div role="status" className={banner + " flex items-center gap-3 p-4 text-sm"}>
          {failed ? "Could not load invitations." : "No pending invitations."}
          <button type="button" aria-label="Close notifications" onClick={() => setShowEmpty(false)}>
            <FiX />
          </button>
        </div>
      )}
    </>
  );
}
