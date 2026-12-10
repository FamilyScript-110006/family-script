"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { useCandidateNavigation } from "./CandidateNavigationProvider";
import {
  FiBell,
  FiChevronDown,
  FiMessageCircle,
  FiMic,
  FiPlus,
  FiSearch,
} from "react-icons/fi";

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
  const { collapsed } = useCandidateNavigation();

  return (
    <header
      className={`fixed right-0 top-0 z-[950] h-[64px] border-b border-[#241f1a]/8 bg-[#fdfcf8] transition-[left] duration-300 max-sm:left-[72px] ${
        collapsed ? "left-[82px]" : "left-[248px] max-lg:left-[82px]"
      }`}
    >
      <div className="flex h-full items-center gap-3 px-6 max-lg:px-4 max-sm:px-3">
        <label className="flex h-10 min-w-0 flex-1 items-center rounded-full border border-[#cbb9c0] bg-[#fbfaf7] px-4 text-[#7b6e72]">
          <FiSearch aria-hidden="true" className="size-4 shrink-0" />
          <span className="sr-only">Search dashboard</span>
          <input
            type="search"
            placeholder="Search"
            className="futura-light h-full min-w-0 flex-1 bg-transparent px-3 text-sm text-[#241f1a] outline-none placeholder:text-[#9a8d91]"
          />
          <FiMic aria-hidden="true" className="size-4 shrink-0" />
        </label>

        <Link
          href="/tree?add=person"
          className="futura-medium inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-[#6f1735] px-4 text-xs text-white shadow-sm transition-colors hover:bg-[#58102a] max-sm:px-3"
        >
          <FiPlus aria-hidden="true" className="size-4" />
          <span className="max-sm:hidden">Create</span>
        </Link>

        <button
          type="button"
          aria-label="Messages"
          className="relative inline-flex size-10 shrink-0 items-center justify-center text-[#241f1a] transition-colors hover:text-[#8a2145]"
        >
          <FiMessageCircle aria-hidden="true" className="size-5" />
        </button>

        <button
          type="button"
          aria-label="Notifications"
          className="relative inline-flex size-10 shrink-0 items-center justify-center text-[#241f1a] transition-colors hover:text-[#8a2145]"
        >
          <FiBell aria-hidden="true" className="size-5" />
          <span className="absolute right-1.5 top-1.5 size-2 rounded-full border border-[#fdfcf8] bg-[#8a2145]" />
        </button>

        <div className="relative">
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
            <div className="absolute right-0 top-12 w-48 rounded-lg border border-[#241f1a]/10 bg-[#fdfcf8] p-2 shadow-xl">
              <p className="truncate px-3 py-2 text-sm text-[#5f5951]">{name}</p>
              <Link
                href="/candidate-dashboard/settings"
                className="block rounded-md px-3 py-2 text-sm hover:bg-[#241f1a]/5"
              >
                User settings
              </Link>
              <Link
                href="/"
                className="block rounded-md px-3 py-2 text-sm hover:bg-[#241f1a]/5"
              >
                Back to website
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
