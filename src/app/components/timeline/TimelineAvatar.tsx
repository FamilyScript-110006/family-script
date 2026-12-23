"use client";

import { useState } from "react";

import { initials } from "@/lib/tree/profile-utils";

/** A round avatar that falls back to initials when there is no photo or it fails to load. */
export default function TimelineAvatar({
  name,
  url,
  deceased,
  size = 40,
  className = "",
}: {
  name: string;
  url: string | null;
  deceased?: boolean;
  size?: number;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
      className={`futura-medium inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-[#5a1b3a] text-soft-ivory ring-1 ring-white/25 ${className}`}
    >
      {url && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} className={`size-full object-cover ${deceased ? "grayscale" : ""}`} />
      ) : (
        initials(name)
      )}
    </span>
  );
}
