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
  onRetryProfile: () => void;
  /** Something about the tree changed (a date, a relationship): reload it. */
  onTreeChanged: () => void;
};

export const sectionTitle =
  "futura-medium text-[12px] uppercase tracking-[0.22em] text-soft-ivory/55";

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
