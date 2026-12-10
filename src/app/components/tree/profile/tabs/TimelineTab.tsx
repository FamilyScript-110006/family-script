import { buildTimeline } from "@/lib/tree/profile-utils";
import type { FamilyProfile } from "@/lib/tree/types";
import { ProfileError, sectionTitle, type TabContext } from "./shared";

export default function TimelineTab({ person, node, model, rels, profile, onRetryProfile }: TabContext) {
  const p: FamilyProfile | null = profile?.status === "ready" ? profile.profile : null;
  const items = node ? buildTimeline(person, node, rels, model, p) : [];

  return (
    <div>
      {profile?.status === "error" && (
        <div className="mb-5">
          <ProfileError message={profile.message} onRetry={onRetryProfile} />
        </div>
      )}

      {items.length === 0 ? (
        <p className="futura-light rounded-2xl border border-dashed border-white/15 px-5 py-8 text-center text-[15px] text-soft-ivory/60">
          {profile?.status === "loading" ? "Loading…" : "No dated events yet."}
        </p>
      ) : (
        <ol className="relative ml-[3.25rem] border-l border-white/15">
          {items.map((it) => (
            <li key={it.key} className="relative pb-7 pl-6 last:pb-0">
              <span className="futura-medium absolute -left-[3.25rem] top-0 w-11 text-right text-[14px] text-soft-ivory/70">
                {it.year}
              </span>
              <span aria-hidden className="absolute -left-[5px] top-[7px] h-2.5 w-2.5 rounded-full bg-[#b4506f]" />
              <p className={sectionTitle}>Life event</p>
              <p className="futura-medium mt-1 text-[18px]">{it.title}</p>
              {it.dateLabel && <p className="futura-light mt-0.5 text-[14px] text-soft-ivory/60">{it.dateLabel}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
