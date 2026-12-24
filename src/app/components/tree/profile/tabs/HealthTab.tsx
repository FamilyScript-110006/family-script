import { ProfileEditButton, ProfileError, sectionTitle, type TabContext } from "./shared";

export default function HealthTab({ node, profile, canEdit, readOnly, onRetryProfile, onEdit }: TabContext) {
  const p = profile?.status === "ready" ? profile.profile : null;
  const blood = node?.bloodGroup || p?.bloodGroup || null;
  const conditions = p?.hereditaryDisorders ?? [];
  const loading = profile?.status === "loading";
  const canEditProfile = canEdit && !!node && profile?.status === "ready";

  return (
    <div>
      {node && !readOnly && (
        <div className="mb-5 flex justify-end">
          {canEdit && <ProfileEditButton label="Edit health" onClick={onEdit} disabled={!canEditProfile} />}
        </div>
      )}

      {profile?.status === "error" && (
        <div className="mb-5">
          <ProfileError message={profile.message} onRetry={onRetryProfile} />
        </div>
      )}

      <div className="flex items-center gap-5">
        <div className="grid h-28 w-28 shrink-0 place-items-center rounded-full border border-white/15 bg-white/[0.03] text-center">
          <div>
            <p className="futura-light text-[11px] text-soft-ivory/60">Blood group</p>
            <p className={`mt-1 ${blood ? "futura-light text-[30px]" : "futura-light text-[14px] italic text-soft-ivory/45"}`}>
              {blood ?? (loading ? "…" : "Not added")}
            </p>
          </div>
        </div>
      </div>

      <h3 className={`${sectionTitle} mt-8`}>Hereditary conditions</h3>
      {conditions.length > 0 ? (
        <ul className="mt-3 flex flex-wrap gap-2">
          {conditions.map((c) => (
            <li key={c} className="futura-medium rounded-full border border-white/15 px-4 py-2 text-[14px]">
              {c}
            </li>
          ))}
        </ul>
      ) : (
        <p className="futura-light mt-3 text-[15px] italic text-soft-ivory/50">
          {loading ? "Loading…" : "None added"}
        </p>
      )}

      <p className="futura-light mt-8 text-[13px] italic text-soft-ivory/50">
        For family awareness only, not medical advice.
      </p>
    </div>
  );
}
