"use client";

import InvitationBanner from "@/app/components/tree/InvitationBanner";
import InviteButton from "@/app/components/tree/InviteButton";
import { useMobileTree } from "@/app/components/tree/MobileTree";
import MobileNavigation from "./MobileNavigation";
import styles from "./MobileNavigation.module.css";
import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useCandidateNavigation } from "./CandidateNavigationProvider";
import {
  FiChevronDown,
  FiChevronUp,
  FiMessageCircle,
  FiMic,
  FiPlus,
  FiSearch,
  FiX,
} from "react-icons/fi";
import InvitationInboxButton from "./InvitationInboxButton";

const FALLBACK_PROFILE_IMAGE =
  "https://picsum.photos/seed/family-script-profile/96/96";

export default function CandidateTopNavbar({
  name,
  image,
}: {
  name: string;
  image?: string | null;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [messagesSeen, setMessagesSeen] = useState(false);
  const { collapsed } = useCandidateNavigation();
  const mobileTree = useMobileTree();
  const pathname = usePathname();
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const messagesPanelRef = useRef<HTMLDivElement>(null);
  const messagesButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setProfileOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [profileOpen]);

  useEffect(() => {
    if (!messagesOpen) return;

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        messagesPanelRef.current?.contains(target) ||
        messagesButtonRef.current?.contains(target)
      ) {
        return;
      }
      setMessagesOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMessagesOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [messagesOpen]);

  return (
    <header
      className={`${styles.header} fixed right-0 top-0 ${messagesOpen || messagesSeen ? "z-[1100]" : "z-[950]"} h-[64px] border-b border-[#241f1a]/8 bg-[#fdfcf8] transition-[left] duration-300 max-sm:left-[72px] ${
        collapsed ? "left-[72px]" : "left-[248px] max-lg:left-[72px]"
      }`}
    >
      <div className={`${styles.bar} flex h-full items-center gap-3 px-6 max-lg:px-4 max-sm:px-1 max-sm:gap-1`}>
        {mobileTree && <MobileNavigation name={name} pathname={pathname} />}
        <div className={`${styles.desktop} contents`}>
        <label className="max-[480px]:hidden flex h-10 min-w-0 flex-1 items-center rounded-full border border-[#cbb9c0] bg-[#fbfaf7] px-4 text-[#7b6e72]">
          <FiSearch aria-hidden="true" className="size-4 shrink-0" />
          <span className="sr-only">Search dashboard</span>
          <input
            type="search"
            placeholder="Search"
            className="futura-light h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-[#241f1a] outline-none placeholder:text-[#9a8d91]"
          />
          <FiMic aria-hidden="true" className="size-4 shrink-0" />
        </label>

        {(pathname !== "/tree" || mobileTree === false) && <InviteButton />}
        {mobileTree === false && pathname !== "/candidate-dashboard" && (
          <Link
            aria-label="Create"
            href="/tree?add=person"
            className="futura-medium inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#6f1735] px-4 text-xs !text-white shadow-sm transition-colors hover:bg-[#58102a] max-sm:px-3"
          >
            <FiPlus aria-hidden="true" className="size-4" />
            <span className="max-sm:hidden">Create</span>
          </Link>
        )}

        </div>
        <button
          ref={messagesButtonRef}
          type="button"
          aria-label="Messages"
          aria-expanded={messagesOpen}
          aria-controls="candidate-messages-panel"
          onClick={() => {
            setMessagesSeen(true);
            setMessagesOpen((open) => !open);
          }}
          className={`relative inline-flex size-10 shrink-0 items-center justify-center transition-colors hover:text-[#8a2145] ${
            messagesOpen ? "text-[#8a2145]" : "text-[#241f1a]"
          }`}
        >
          <FiMessageCircle aria-hidden="true" className="size-5" />
        </button>

        <InvitationBanner hidden={messagesOpen || profileOpen} />

        <div ref={profileMenuRef} className={`${styles.desktop} relative`}>
          <button
            type="button"
            aria-label="Open profile menu"
            aria-expanded={profileOpen}
            onClick={() => setProfileOpen((open) => !open)}
            className="flex h-10 items-center gap-1.5 outline-none"
          >
            <span className="size-8 overflow-hidden rounded-full ring-1 ring-[#241f1a]/15">
              <Image
                src={image || FALLBACK_PROFILE_IMAGE}
                alt=""
                width={32}
                height={32}
                unoptimized
                className="size-full object-cover"
              />
            </span>
            <FiChevronDown aria-hidden="true" className="size-3.5 text-[#241f1a]/70 max-sm:hidden" />
          </button>

          {profileOpen && (
            <div className="absolute right-0 top-12 w-48 rounded-lg border border-white/10 bg-[#4a1023] p-2 text-white shadow-xl">
              <p className="truncate px-3 py-2 text-sm text-white/70">{name}</p>
              <Link
                href="/candidate-dashboard/settings"
                className="block rounded-md px-3 py-2 text-sm hover:bg-white/10"
              >
                User settings
              </Link>
              <Link
                href="/"
                className="block rounded-md px-3 py-2 text-sm hover:bg-white/10"
              >
                Back to website
              </Link>
            </div>
          )}
        </div>
      </div>

      {messagesOpen && (
        <div
          ref={messagesPanelRef}
          id="candidate-messages-panel"
          role="dialog"
          aria-label="Messages"
          className="fixed bottom-0 right-6 z-[1100] flex h-[min(520px,calc(100dvh-80px))] w-[360px] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-t-xl border border-[#e4d9dc] bg-[#fdfcf8] text-[#241f1a] shadow-[0_8px_40px_rgba(36,31,26,0.22)] max-sm:right-2"
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-[#e9e1e3] px-4">
            <h2 className="futura-medium text-[17px]">Messaging</h2>
            <button
              type="button"
              aria-label="Close messages"
              onClick={() => setMessagesOpen(false)}
              className="grid size-9 place-items-center rounded-full text-[#62575b] transition-colors hover:bg-[#f2ecee] hover:text-[#8a2145]"
            >
              <FiX aria-hidden="true" className="size-5" />
            </button>
          </div>
          <label className="mx-4 mt-4 flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#f2eef0] px-3 text-[#7b6e72]">
            <FiSearch aria-hidden="true" className="size-4" />
            <span className="sr-only">Search messages</span>
            <input
              type="search"
              placeholder="Search messages"
              className="min-w-0 flex-1 bg-transparent text-sm text-[#241f1a] outline-none placeholder:text-[#92878b]"
            />
          </label>
          <div className="flex flex-1 flex-col items-center justify-center px-8 text-center">
            <span className="mb-3 grid size-12 place-items-center rounded-full bg-[#f3e8ec] text-[#8a2145]">
              <FiMessageCircle aria-hidden="true" className="size-6" />
            </span>
            <p className="futura-medium text-[15px]">No conversations yet</p>
            <p className="mt-1 text-[13px] leading-5 text-[#756a6e]">
              Your messages will appear here when you start a conversation.
            </p>
          </div>
        </div>
      )}

      {!messagesOpen && messagesSeen && (
        <button
          type="button"
          aria-label="Reopen messages"
          aria-controls="candidate-messages-panel"
          onClick={() => setMessagesOpen(true)}
          className="fixed bottom-0 right-6 z-[1100] flex h-10 w-[190px] max-w-[calc(100vw-1rem)] items-center gap-2 rounded-t-xl border border-b-0 border-[#e4d9dc] bg-[#fdfcf8] px-4 text-left text-[#241f1a] shadow-[0_8px_32px_rgba(36,31,26,0.2)] transition-colors hover:bg-[#f7f1f3] max-sm:right-2"
        >
          <FiMessageCircle aria-hidden="true" className="size-4 text-[#8a2145]" />
          <span className="futura-medium flex-1 text-[13px]">Messaging</span>
          <FiChevronUp aria-hidden="true" className="size-4 text-[#756a6e]" />
        </button>
      )}
    </header>
  );
}
