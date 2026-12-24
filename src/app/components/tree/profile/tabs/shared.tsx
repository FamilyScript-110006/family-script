import type { Person, TreeModel } from "@/lib/tree/layout";
import type { ApiNode, ApiRelationship } from "@/lib/tree/types";
import type { ProfileState } from "../usePersonProfile";

/** Everything a tab needs to render one person. */
export type TabContext = {
  treeId: string;
  person: Person;
  node: ApiNode | null;
  model: TreeModel;
  rels: ApiRelationship[];
  profile: ProfileState | null;
  canEdit: boolean;
  readOnly: boolean;
  onRetryProfile: () => void;
  onEdit: () => void;
  onSaveOverviewField: (field: OverviewField, value: string) => Promise<void>;
  onTreeChanged: () => void;
};

export type OverviewField =
  | "fullName"
  | "nickname"
  | "maidenName"
  | "currentLocation"
  | "birthDate"
  | "birthPlace"
  | "deathDate"
  | "deathPlace"
  | "marriageDate"
  | "nativePlace"
  | "occupation"
  | "bio";

export const sectionTitle =
  "futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55";

function PencilIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L8 18l-4 1 1-4Z" />
    </svg>
  );
}

export function ProfileEditButton({
  label,
  onClick,
  disabled = false,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="futura-medium inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-[13px] transition-colors hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <PencilIcon className="size-3.5" />
      {label}
    </button>
  );
}

export function ProfileIconButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="grid size-7 shrink-0 place-items-center rounded-full text-soft-ivory/45 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d98aa8]"
    >
      <PencilIcon className="size-3.5" />
    </button>
  );
}

export function ProfileError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="futura-light flex items-center justify-between gap-4 rounded-2xl border border-white/15 px-4 py-3 text-[14px]">
      <span className="text-soft-ivory/80">{message}</span>
      <button
        type="button"
        onClick={onRetry}
        className="futura-medium shrink-0 rounded-full border border-white/20 px-4 py-1.5 text-[13px] transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#d98aa8]"
      >
        Try again
      </button>
    </div>
  );
}
