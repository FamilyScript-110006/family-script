"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { FiMonitor } from "react-icons/fi";

const query = "(max-width: 767px), (pointer: coarse) and (max-height: 540px) and (max-width: 1024px)";

function subscribe(update: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", update);
  return () => media.removeEventListener("change", update);
}

export function useMobileTree() {
  return useSyncExternalStore<boolean | null>(
    subscribe,
    () => window.matchMedia(query).matches,
    () => null,
  );
}

export function MobileTreeNotice() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} aria-labelledby="mobile-tree-title" aria-describedby="mobile-tree-message"
      className="fixed inset-0 m-auto w-[min(360px,90vw)] rounded-3xl border border-white/15 bg-[#210d19] p-6 text-center text-soft-ivory shadow-2xl backdrop:bg-black/65 backdrop:backdrop-blur-sm">
      <FiMonitor aria-hidden className="mx-auto mb-4 size-8 text-[#efc887]" />
      <h2 id="mobile-tree-title" className="futura-medium text-xl">View only on mobile</h2>
      <p id="mobile-tree-message" className="mt-3 leading-relaxed text-white/75">
        You can explore your family tree and view profiles here. To add people or edit your tree, open Family Script on a laptop or desktop.
      </p>
      <form method="dialog">
        <button className="mt-6 w-full rounded-full bg-[#811f47] py-3 text-white">View my tree</button>
      </form>
    </dialog>
  );
}
