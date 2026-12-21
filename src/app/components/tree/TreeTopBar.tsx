"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

type Props = {
  treeId: string;
  /** Reports dropdown open/closed so AutoHideTopBar can keep the bar visible. */
  onCreateOpenChange?: (open: boolean) => void;
  onAddPerson?: () => void;
  onRecordScript?: () => void;
  onStartConversation?: () => void;
  onUploadPhotos?: () => void;
  onScheduleCall?: () => void;
};

type AccessibleTree = {
  id: string;
  name: string;
  type: string;
  isOwned: boolean;
};

const icon = (d: ReactNode) => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    {d}
  </svg>
);

export default function TreeTopBar({
  treeId,
  onCreateOpenChange,
  onAddPerson,
  onRecordScript,
  onStartConversation,
  onUploadPhotos,
  onScheduleCall,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [trees, setTrees] = useState<AccessibleTree[]>([]);
  const [treeError, setTreeError] = useState("");
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    let active = true;
    void fetch("/api/trees/accessible", { credentials: "same-origin" })
      .then(async (response) => {
        const json = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(json?.message ?? "Could not load accessible trees.");
        }
        const data = json?.data;
        if (!Array.isArray(data)) throw new Error("Accessible tree list is unavailable.");
        return data as AccessibleTree[];
      })
      .then((data) => {
        if (active) {
          setTrees(data);
          setTreeError("");
        }
      })
      .catch((caught: unknown) => {
        if (active) {
          setTreeError(
            caught instanceof Error ? caught.message : "Could not load accessible trees.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const setMenu = (v: boolean, returnFocus = false) => {
    setOpen(v);
    onCreateOpenChange?.(v);
    if (!v && returnFocus) buttonRef.current?.focus();
  };

  // focus the first item when the menu opens
  useEffect(() => {
    if (open) itemRefs.current[0]?.focus();
  }, [open]);

  const focusItem = (i: number) => {
    const n = itemRefs.current.length;
    itemRefs.current[(i + n) % n]?.focus();
  };

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const i = itemRefs.current.findIndex((el) => el === document.activeElement);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusItem(i + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusItem(i - 1);
        break;
      case "Home":
        e.preventDefault();
        focusItem(0);
        break;
      case "End":
        e.preventDefault();
        focusItem(-1);
        break;
      case "Tab":
        setMenu(false);
        break;
    }
  };

  // close on outside click / Escape
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenu(false, true);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const items: Array<{ label: string; run?: () => void; svg: ReactNode }> = [
    { label: "Add a person", run: onAddPerson ?? (() => console.log("TODO: open Add Person modal")), svg: icon(<path d="M12 5v14M5 12h14" />) },
    { label: "Record a Script", run: onRecordScript ?? (() => console.log("TODO: Record a Script")), svg: icon(<><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></>) },
    { label: "Start a conversation", run: onStartConversation ?? (() => console.log("TODO: Start a conversation")), svg: icon(<path d="M4 5h16v11H9l-5 4z" />) },
    { label: "Upload photos", run: onUploadPhotos ?? (() => console.log("TODO: Upload photos")), svg: icon(<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="9" cy="10" r="1.5" /><path d="m21 16-5-5-8 8" /></>) },
    { label: "Schedule a family call", run: onScheduleCall ?? (() => console.log("TODO: Schedule a family call")), svg: icon(<><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M8 3v4M16 3v4M3 10h18" /></>) },
  ];

  return (
    <div className="mx-auto flex w-full max-w-[950px] items-center gap-2 rounded-b-3xl bg-[#d9d4d6]/90 px-3 py-3 backdrop-blur-md sm:gap-4 sm:px-6">
      <label className="sr-only" htmlFor="tree-switcher">Switch family tree</label>
      {trees.length > 1 ? (
        <select
          id="tree-switcher"
          value={treeId}
          onChange={(event) => {
            router.push(`/tree?treeId=${encodeURIComponent(event.target.value)}`);
          }}
          className="h-11 w-[88px] truncate rounded-full border border-[#4a1230]/15 bg-white/95 px-2 text-xs text-[#3a0f26] outline-none focus-visible:ring-2 focus-visible:ring-[#7b163c] sm:w-auto sm:max-w-[180px] sm:px-3 sm:text-sm"
        >
          {trees.map((tree) => (
            <option key={tree.id} value={tree.id}>
              {tree.name} · {tree.isOwned ? "My tree" : "Shared"}
            </option>
          ))}
        </select>
      ) : treeError ? (
        <span role="alert" className="max-w-36 text-xs text-[#7b163c]">{treeError}</span>
      ) : null}

      {/* search */}
      <div className="flex h-11 flex-1 items-center gap-3 rounded-full bg-white/95 px-4 text-[#3a0f26]">
        {icon(<><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></>)}
        <input
          type="search"
          aria-label="Search your family"
          className="h-full w-full bg-transparent text-[15px] outline-none"
        />
      </div>

      {/* Create + dropdown */}
      <div ref={wrapRef} className="relative z-10">
        <button
          ref={buttonRef}
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setMenu(!open)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && !open) {
              e.preventDefault();
              setMenu(true);
            }
          }}
          className="futura-medium flex h-11 cursor-pointer items-center gap-2 rounded-full bg-[#4a1230] px-5 text-[15px] text-white"
        >
          + Create
        </button>

        {open && (
          <div
            role="menu"
            aria-label="Create"
            onKeyDown={onMenuKeyDown}
            className="absolute right-0 top-[calc(100%+8px)] z-20 w-[300px] rounded-2xl bg-[#fdfaf5] p-2 text-[#1b0b14] shadow-xl"
          >
            {items.map((it, idx) => (
              <button
                key={it.label}
                ref={(el) => {
                  itemRefs.current[idx] = el;
                }}
                role="menuitem"
                type="button"
                tabIndex={-1}
                onClick={() => {
                  setMenu(false, true);
                  it.run?.();
                }}
                className="futura-medium flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-[15px] hover:bg-black/5 focus:bg-black/5 focus:outline-none"
              >
                {it.svg}
                {it.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* chat / bell / avatar placeholders: swap for your real ones */}
      <button type="button" aria-label="Messages" className="text-[#4a1230]">
        {icon(<path d="M4 5h16v11H9l-5 4z" />)}
      </button>
      <button type="button" aria-label="Notifications" className="text-[#4a1230]">
        {icon(<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4" />)}
      </button>
      <div className="h-10 w-10 rounded-full bg-[#4a1230]" aria-label="Your profile" />
    </div>
  );
}
