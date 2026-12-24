"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { FiArrowUpRight, FiMenu, FiSettings, FiX } from "react-icons/fi";
import InviteButton from "@/app/components/tree/InviteButton";
import { navigation } from "./CandidateSidebar";
import styles from "./MobileNavigation.module.css";

export default function MobileNavigation({
  name,
  pathname,
}: {
  name: string;
  pathname: string;
}) {
  const drawer = useRef<HTMLDialogElement>(null);
  const slider = useRef<HTMLElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const close = () => drawer.current?.close();

  useEffect(() => {
    close();
    const strip = slider.current;
    const active = strip?.querySelector<HTMLElement>('[aria-current="page"]');
    if (strip && active) {
      strip.scrollLeft =
        active.offsetLeft - (strip.clientWidth - active.offsetWidth) / 2;
    }
  }, [pathname]);

  return (
    <>
      <button
        type="button"
        aria-label="Open navigation"
        aria-haspopup="dialog"
        aria-controls="candidate-drawer"
        className="grid size-11 shrink-0 place-items-center text-[#540e29]"
        onClick={() => drawer.current?.showModal()}
      >
        <FiMenu size={23} />
      </button>
      <nav ref={slider} className={styles.slider} aria-label="Quick navigation">
        {navigation.map(({ label, href }) => (
          <Link
            key={href}
            href={href}
            aria-current={pathname === href ? "page" : undefined}
          >
            {label}
          </Link>
        ))}
      </nav>
      <dialog
        id="candidate-drawer"
        aria-label="Navigation"
        ref={drawer}
        className={styles.drawer}
        onClick={(event) => {
          if (
            event.target === event.currentTarget &&
            event.clientX >= event.currentTarget.getBoundingClientRect().right
          )
            close();
        }}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          start.current =
            event.touches.length === 1
              ? { x: touch.clientX, y: touch.clientY }
              : null;
        }}
        onTouchEnd={(event) => {
          const touch = event.changedTouches[0];
          if (
            start.current &&
            start.current.x - touch.clientX >
              Math.max(60, Math.abs(start.current.y - touch.clientY))
          )
            close();
          start.current = null;
        }}
      >
        <div className="flex items-center justify-between border-b border-white/15 pb-4">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[.2em] text-[#efca9a]">
              Family Script
            </p>
            <p className="mt-1 truncate text-xl">{name}</p>
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={close}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-white/10"
          >
            <FiX size={20} />
          </button>
        </div>
        <nav aria-label="Main navigation" className="my-5">
          {navigation.map(({ label, href, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              onClick={close}
              aria-current={pathname === href ? "page" : undefined}
            >
              <Icon aria-hidden size={20} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto border-t border-white/15 pt-3">
          {pathname !== "/tree" && (
            <div className="mb-2 px-3" onClick={close}>
              <InviteButton />
            </div>
          )}
          <Link
            href="/candidate-dashboard/settings"
            onClick={close}
            aria-current={
              pathname === "/candidate-dashboard/settings" ? "page" : undefined
            }
          >
            <FiSettings aria-hidden size={20} />
            User settings
          </Link>
          <Link href="/" onClick={close}>
            <FiArrowUpRight aria-hidden size={20} />
            Back to website
          </Link>
        </div>
      </dialog>
    </>
  );
}
