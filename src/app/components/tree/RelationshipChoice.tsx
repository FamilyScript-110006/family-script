"use client";

import { useId, useRef } from "react";
import { FiInfo } from "react-icons/fi";
import type { ParentKind, Relation } from "@/lib/tree/relation-map";

export const roleHelp: Record<Relation, string> = {
  parent: "The person you add is a parent of the selected person.",
  child: "The selected person is a parent of the child you add.",
  partner:
    "Choose a current or past relationship. This does not automatically connect children to both partners.",
  sibling: "Choose how the siblings are related and which parents they share, if known.",
};

export const parentHelp: Record<ParentKind | "unknown", string> = {
  BIOLOGICAL: "A biological parent and child are related by birth.",
  ADOPTIVE: "Adoption makes someone a permanent legal parent of the child.",
  STEP: "A stepparent is the partner of a child's parent. They may help raise the child without adopting them.",
  FOSTER:
    "A foster parent cares for a child, often temporarily. Fostering does not make them an adoptive parent.",
  unknown:
    "Use this when you know the parent and child are connected but do not know the type of relationship.",
};

export function explainRelation(relation: Relation, option: string | null, name: string, kind?: ParentKind) {
  if (relation === "child") return parentHelp[(option as ParentKind) || "unknown"] ?? parentHelp.unknown;
  if (relation === "parent") {
    if (kind) return parentHelp[kind];
    if (option === "mother" || option === "father")
      return `This records them as ${name}’s ${option}. You can also specify the type of parent relationship.`;
    return "Use Parent if you prefer not to specify mother or father.";
  }
  const meanings: Record<string, string> = {
    married: `They and ${name} are currently married.`,
    partnered: `They and ${name} are a couple. This does not record a marriage.`,
    engaged: `They and ${name} plan to marry.`,
    separated: `They and ${name} have separated but are still married.`,
    divorced: `They were married to ${name}, and the marriage ended in divorce.`,
    former: `They and ${name} were a couple but are no longer together. This does not record a divorce.`,
    deceased: `${name} was widowed when this spouse died.`,
    full: `They share both biological parents with ${name}.`,
    half: `They share exactly one biological parent with ${name}, either their mother or their father.`,
    step: `One of their parents is or was a partner of one of ${name}’s parents. They do not share a biological parent.`,
    adoptive: `They became siblings through adoption into the same family. They may have different biological parents.`,
    unspecified: `Choose this if you know they are ${name}’s sibling but are unsure how they are related.`,
  };
  return meanings[option ?? ""] ?? roleHelp[relation];
}

export function RelationshipChoice({
  label,
  help,
  selected,
  onSelect,
  tile = false,
}: {
  label: string;
  help: string;
  selected: boolean;
  onSelect: () => void;
  tile?: boolean;
}) {
  const id = useId();
  const tip = useRef<HTMLDivElement>(null);
  return (
    <div
      className={`relative flex items-center border transition-colors ${tile ? "rounded-xl" : "rounded-full"} ${selected ? "border-[#ce7793] bg-[#591632] text-white" : "border-white/15 bg-white/[0.03] text-soft-ivory/85 hover:bg-white/10"}`}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-describedby={id}
        onClick={onSelect}
        className={`flex-1 rounded-[inherit] pl-3 pr-1 text-left focus-visible:outline-2 ${tile ? "py-3 text-base sm:pl-4" : "py-2 text-sm"}`}
      >
        {label}
      </button>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`About ${label}`}
        className="mr-1 grid size-8 shrink-0 place-items-center rounded-full text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-2"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          if (!tip.current) return;
          const width = Math.min(310, window.innerWidth - 24);
          Object.assign(tip.current.style, {
            width: width + "px",
            left: Math.max(12, Math.min(box.left - width / 2, window.innerWidth - width - 12)) + "px",
            top: box.bottom + 190 < window.innerHeight ? box.bottom + 6 + "px" : "auto",
            bottom: box.bottom + 190 < window.innerHeight ? "auto" : window.innerHeight - box.top + 6 + "px",
          });
        }}
      >
        <FiInfo size={16} aria-hidden />
      </button>
      <div
        ref={tip}
        id={id}
        popover="auto"
        className="fixed inset-auto m-0 rounded-xl border border-white/20 bg-[#402231] p-4 text-sm leading-relaxed text-soft-ivory shadow-2xl"
      >
        <strong className="mb-1 block text-[#efadc2]">{label}</strong>
        {help}
      </div>
    </div>
  );
}
