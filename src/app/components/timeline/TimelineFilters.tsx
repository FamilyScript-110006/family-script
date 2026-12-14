"use client";

import {
  CATEGORY_FILTERS,
  SCOPES,
  type CategoryFilter as CategoryId,
  type TimelineScope,
} from "@/lib/tree/timeline-filters";

// on phones each control is one line that scrolls sideways, so the filters never eat the list
const scrollRow = "max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden";
const group = `flex max-w-full flex-wrap items-center gap-1 rounded-[24px] border border-white/15 bg-white/[0.04] p-1.5 ${scrollRow}`;
const pill = "futura-medium shrink-0 whitespace-nowrap rounded-full px-4 py-2 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8]";

/** Whose events: Everyone / Mother's side / ... Person-specific scopes are disabled without a linked node. */
export function ScopeFilter({
  value,
  onChange,
  hasLinkedNode,
}: {
  value: TimelineScope;
  onChange: (scope: TimelineScope) => void;
  hasLinkedNode: boolean;
}) {
  return (
    <div role="group" aria-label="Whose events" className={group}>
      {SCOPES.map((scope) => {
        const disabled = scope.personal && !hasLinkedNode;
        return (
          <button
            key={scope.id}
            type="button"
            disabled={disabled}
            aria-pressed={value === scope.id}
            title={disabled ? "Link yourself to a person in the tree to use this" : undefined}
            onClick={() => onChange(scope.id)}
            className={`${pill} ${
              value === scope.id ? "bg-white/12 text-white" : "text-soft-ivory/65 hover:text-white"
            } disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:text-soft-ivory/65`}
          >
            {scope.label}
          </button>
        );
      })}
    </div>
  );
}

export type TimelineViewId = "editorial" | "filmstrip";

const VIEWS: ReadonlyArray<{ id: TimelineViewId; label: string }> = [
  { id: "editorial", label: "Editorial" },
  { id: "filmstrip", label: "Filmstrip" },
];

/** Switches between the Editorial list and the Filmstrip. */
export function ViewSwitcher({ value, onChange }: { value: TimelineViewId; onChange: (view: TimelineViewId) => void }) {
  return (
    <div role="group" aria-label="View" className={group}>
      {VIEWS.map((view) => (
        <button
          key={view.id}
          type="button"
          aria-pressed={value === view.id}
          onClick={() => onChange(view.id)}
          className={`${pill} ${value === view.id ? "bg-white/12 text-white" : "text-soft-ivory/65 hover:text-white"}`}
        >
          {view.label}
        </button>
      ))}
    </div>
  );
}

/** Narrows the scoped events. Counts come from the scope, so they always add up to what the chip will show. */
export function CategoryFilter({
  value,
  counts,
  onChange,
}: {
  value: CategoryId;
  counts: Record<CategoryId, number>;
  onChange: (category: CategoryId) => void;
}) {
  return (
    <div role="group" aria-label="Kind of moment" className={`flex flex-wrap justify-center gap-2 max-sm:justify-start ${scrollRow}`}>
      {CATEGORY_FILTERS.map((c) => (
        <button
          key={c.id}
          type="button"
          aria-pressed={value === c.id}
          onClick={() => onChange(c.id)}
          className={`futura-medium shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[13px] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d98aa8] ${
            value === c.id ? "border-white/45 bg-white/12 text-white" : "border-white/15 text-soft-ivory/65 hover:border-white/30 hover:text-white"
          }`}
        >
          {c.label}
          <span className="ml-1.5 text-soft-ivory/45">{counts[c.id]}</span>
        </button>
      ))}
    </div>
  );
}
