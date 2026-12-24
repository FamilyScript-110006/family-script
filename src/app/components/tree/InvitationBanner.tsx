"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FiBell, FiX } from "react-icons/fi";

const roles = { VIEWER: "Viewer", EDITOR: "Memory Keeper", CONTRIBUTOR: "Contributor", ADMIN: "Admin" };
type Signup = { id: string; title: string; message: string; entityId: string | null };
type Invite = {
  id: string;
  reviewPath: string | null;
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
  const [updates, setUpdates] = useState<Signup[]>([]);
  const count = items.length + updates.length;
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<"accept" | "decline" | "read" | null>(null);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  useEffect(() => {
    if (busy) return;
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden) return;
      pending = true;

      try {
        const response = await fetch(endpoint + "?updates=1", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const { data } = (await response.json()) as { data: { items: Invite[]; updates: Signup[] } };
        if (controller.signal.aborted) return;
        setFailed(false);
        setItems(data.items);
        setUpdates(data.updates);
        setLoaded(true);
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

  async function dismiss(id: string) {
    setBusy("read");
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      if (!response.ok) throw new Error();
      setUpdates(old => old.filter(update => update.id !== id));
    } catch {
      setError("Could not dismiss notification.");
    } finally {
      setBusy(null);
    }
  }

  async function respond(current: Invite, action: "accept" | "decline") {
    if (!current || busy) return;
    setBusy(action);
    setError("");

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


  return (
    <div ref={root} className={onboarding ? "fixed right-3 top-3 z-[2100]" : "relative shrink-0"}>
      <button type="button" aria-label={"Notifications, " + count + " unread notifications"}
        aria-expanded={open && !hidden}
        onClick={() => {
          if (!open) setReload(value => value + 1);
          setOpen(!open);
        }}
        className={"relative inline-flex size-10 items-center justify-center rounded-full text-[#4a0626] hover:bg-black/5 " + (onboarding ? "bg-white" : "")}>
        <FiBell size={20} />
        {!!count && <span className="absolute right-0 top-0 rounded-full bg-[#540625] px-1.5 text-xs text-white">{count}</span>}
      </button>
      {open && !hidden && (
        <section aria-label="Notifications" className="absolute -right-2 top-full z-[2101] mt-2 max-h-[75dvh] w-[min(380px,80vw)] overflow-y-auto rounded-2xl border border-white/15 bg-[#30101f] p-5 text-left text-sm text-[#fffaf4] shadow-xl">
          <div className="flex items-center justify-between">
            <h2 className="text-lg">Notifications</h2>
            <button type="button" aria-label="Close invitations" onClick={() => setOpen(false)}><FiX size={20} /></button>
          </div>
          {failed && <p role="alert">Could not refresh invitations.</p>}
          {error && <p role="alert">{error}</p>}
          {!failed && !count && <p className="mt-4 opacity-75">{loaded ? "No new notifications." : "Checking invitations..."}</p>}
          {updates.map(update => (
            <article key={update.id} className="mt-4 border-t border-white/15 pt-4 wrap-anywhere">
              <strong>{update.title}</strong>
              <p className="my-2 opacity-80">{update.message}</p>
              <div className="flex justify-between">
                {update.entityId && <a className="underline" href={"/tree?treeId=" + encodeURIComponent(update.entityId)}>Open tree</a>}
                <button type="button" disabled={!!busy} onClick={() => dismiss(update.id)}>Dismiss</button>
              </div>
            </article>
          ))}
          {items.map(item => (
            <article key={item.id} className="mt-4 border-t border-white/15 pt-4 wrap-anywhere">
              <strong>{item.inviter}</strong> {item.reviewPath ? "requested a profile link in" : "invited you to view"} <strong>{item.treeName}</strong>
              <p className="mt-2 text-xs opacity-75">{roles[item.role]} &middot; {item.people} people &middot; Expires {new Date(item.expiresAt).toLocaleDateString()}</p>
              <div className="mt-4 flex gap-4">
                {item.reviewPath ? <a href={item.reviewPath}>Review request</a> :
                  <button type="button" disabled={!!busy} onClick={() => respond(item, "accept")} className="rounded-full bg-[#fffaf4] px-4 py-2 text-[#540625]">Accept &amp; view tree</button>}
                <button type="button" disabled={!!busy} onClick={() => respond(item, "decline")}>Decline</button>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
