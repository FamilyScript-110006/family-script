import type { ReactNode } from "react";

import { formatDate, formatDay, fullName } from "@/lib/tree/profile-utils";
import { ProfileError, type TabContext } from "./shared";

function Row({ label, children, muted }: { label: string; children: ReactNode; muted?: boolean }) {
  return (
    <div className="border-b border-white/10 py-4 first:pt-0">
      <dt className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">{label}</dt>
      <dd className={`mt-1.5 text-[18px] ${muted ? "futura-light italic text-soft-ivory/45" : "futura-medium"}`}>
        {children}
      </dd>
    </div>
  );
}

const NOT_ADDED = "Not added";

export default function OverviewTab({ person, node, profile, onRetryProfile }: TabContext) {
  const loading = profile?.status === "loading";
  const p = profile?.status === "ready" ? profile.profile : null;

  const name = node ? fullName(node) || person.name : person.name;
  const born = formatDate(node?.birthDate);
  const died = formatDate(node?.deathDate);
  const occupation = node?.occupation || p?.occupation || null;
  const location = p?.currentLocation || null;
  const updated = formatDay(node?.updatedAt);

  const hasDeath = !!(died || node?.deathPlace || person.deceased);

  return (
    <div>
      {profile?.status === "error" && (
        <div className="mb-5">
          <ProfileError message={profile.message} onRetry={onRetryProfile} />
        </div>
      )}

      <dl>
        <Row label="Full name">{name}</Row>
        {node?.nickname && <Row label="Known as">{node.nickname}</Row>}
        {node?.maidenName && <Row label="Maiden name">{node.maidenName}</Row>}

        <Row label="Current location" muted={!location}>
          {location ?? (loading ? "Loading…" : NOT_ADDED)}
        </Row>
        <Row label="Date of birth" muted={!born}>{born ?? NOT_ADDED}</Row>
        <Row label="Place of birth" muted={!node?.birthPlace}>{node?.birthPlace || NOT_ADDED}</Row>

        {hasDeath && <Row label="Date of passing" muted={!died}>{died ?? NOT_ADDED}</Row>}
        {node?.deathPlace && <Row label="Place of passing">{node.deathPlace}</Row>}

        {p?.marriageDate && <Row label="Marriage date">{formatDate(p.marriageDate)}</Row>}
        {p?.nativePlace && <Row label="Native place">{p.nativePlace}</Row>}

        <Row label="Occupation" muted={!occupation}>{occupation ?? NOT_ADDED}</Row>
        {node?.bio && (
          <Row label="About">
            <span className="futura-light block whitespace-pre-line text-[16px] leading-relaxed text-soft-ivory/85">
              {node.bio}
            </span>
          </Row>
        )}
      </dl>

      {updated && <p className="futura-light mt-5 text-[13px] italic text-soft-ivory/50">Last updated {updated}</p>}
    </div>
  );
}
