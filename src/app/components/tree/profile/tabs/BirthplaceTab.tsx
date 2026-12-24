import { ProfileEditButton, ProfileError, sectionTitle, type TabContext } from "./shared";

const NOT_ADDED = "Not added";

export default function BirthplaceTab({
  node,
  profile,
  canEdit,
  readOnly,
  onRetryProfile,
  onEdit,
}: TabContext) {
  const nativePlace = profile?.status === "ready" ? profile.profile?.nativePlace : null;
  const loading = profile?.status === "loading";
  const canEditProfile = canEdit && !!node && profile?.status === "ready";

  return (
    <div>
      {node && !readOnly && (
        <div className="mb-5 flex justify-end">
          {canEdit && <ProfileEditButton label="Edit birthplace" onClick={onEdit} disabled={!canEditProfile} />}
        </div>
      )}

      {profile?.status === "error" && (
        <div className="mb-5">
          <ProfileError message={profile.message} onRetry={onRetryProfile} />
        </div>
      )}

      <h3 className={sectionTitle}>Birthplace details</h3>
      <dl className="mt-4 space-y-5">
        <div className="border-b border-white/10 pb-4">
          <dt className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">
            Place of birth
          </dt>
          <dd className="futura-medium mt-1.5 text-[18px]">
            {node?.birthPlace || NOT_ADDED}
          </dd>
        </div>
        <div className="border-b border-white/10 pb-4">
          <dt className="futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55">
            Native place
          </dt>
          <dd className={`mt-1.5 text-[18px] ${nativePlace ? "futura-medium" : "futura-light italic text-soft-ivory/45"}`}>
            {nativePlace ?? (loading ? "Loading…" : NOT_ADDED)}
          </dd>
        </div>
      </dl>
    </div>
  );
}
