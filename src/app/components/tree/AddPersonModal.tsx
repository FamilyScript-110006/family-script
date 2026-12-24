"use client";

import { isPersonDeceased } from "@/lib/tree/layout";
import { findNameMatches } from "@/lib/tree/name-matches";
import { LuNetwork, LuPointer, LuSparkles } from "react-icons/lu";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  DEFAULT_SUB_OPTION,
  getRelation,
  relationNoun,
  type Relation,
  type ParentKind,
  type SiblingParent,
  parentKinds,
} from "@/lib/tree/relation-map";
import {
  createPerson,
  createTreeConnection,
  splitName,
  emptyForm,
  validatePerson,
  type FormErrors,
  type PersonForm,
  type Progress,
} from "@/lib/tree/person-api";
import { planSiblingParents } from "@/lib/tree/relationship-rules";
import type { ApiNode, ApiRelationship } from "@/lib/tree/types";

import {
  RelationshipChoice,
  explainRelation,
  parentHelp,
} from "./RelationshipChoice";
import AddRelationshipForm from "./profile/tabs/AddRelationshipForm";
import AddPersonDetails from "./AddPersonDetails";
import NodeLinkInvitationPanel from "./NodeLinkInvitationPanel";
import ShareTreeInvitationPanel from "./ShareTreeInvitationPanel";

export type ConnectionChoice = {
  connectedId: string;
  relation: Relation;
  subOption: string | null;
};

type Props = {
  open: boolean;
  onClose: () => void;
  treeId: string;
  /** Every node in the tree (the same list GET /api/trees/[treeId]/nodes returns). */
  nodes: ApiNode[];
  relationships: ApiRelationship[];
  /** Whether the signed-in user already has a linked node in this tree. */
  hasYouNode: boolean;
  /** Selected node on the canvas, else the logged-in user's node. */
  defaultConnectedId: string | null;
  /** Reload and focus the person after creating a node or connecting an existing one. */
  onCreated: (nodeId: string, connected: boolean) => void;
};

const nameOf = (n: ApiNode) =>
  n.displayName?.trim() ||
  [n.firstName, n.middleName, n.lastName].filter(Boolean).join(" ").trim();
const yearOf = (n: ApiNode) =>
  n.birthDate ? new Date(n.birthDate).getUTCFullYear() : null;

function Avatar({ node, size = 28 }: { node: ApiNode; size?: number }) {
  return node.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={node.avatarUrl}
      alt=""
      width={size}
      height={size}
      className={`rounded-full object-cover ${isPersonDeceased(node) ? "grayscale" : ""}`}
      style={{ width: size, height: size }}
    />
  ) : (
    <span
      className="grid place-items-center rounded-full bg-[#5a1b3a] text-[12px] text-white"
      style={{ width: size, height: size }}
    >
      {nameOf(node).charAt(0).toUpperCase()}
    </span>
  );
}

function RelationPicker({
  relation,
  subOption,
  onSubOptionChange,
  children,
  name,
}: {
  relation: Relation | null;
  subOption: string | null;
  onSubOptionChange: (option: string) => void;
  children?: React.ReactNode;
  name: string;
}) {
  const definition = relation ? getRelation(relation) : null;

  return (
    <>
      {relation && definition?.subOptions && (
        <div className="mt-2">
          <p className="mb-2 text-sm text-soft-ivory/75">
            {
              {
                parent: "Parent role",
                child: "Child relationship",
                partner: "Relationship status",
                sibling: "Sibling relationship",
              }[relation]
            }
          </p>
          <div
            className="flex flex-wrap gap-2"
            role="group"
            aria-label="Type of connection"
          >
            {definition.subOptions.map((option) => (
              <RelationshipChoice
                key={option.id}
                label={option.label}
                help={explainRelation(relation, option.id, name)}
                selected={subOption === option.id}
                onSelect={() => onSubOptionChange(option.id)}
              />
            ))}
          </div>
        </div>
      )}
      {children}
    </>
  );
}

/* ------------------------------------------------------------- Connected to */

function ConnectedToSelect({
  nodes,
  value,
  onChange,
}: {
  nodes: ApiNode[];
  value: string | null;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);

  const selected = nodes.find((n) => n.id === value) ?? null;

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const sorted = [...nodes].sort((a, b) =>
      nameOf(a).localeCompare(nameOf(b)),
    );
    return needle
      ? sorted.filter((n) => nameOf(n).toLowerCase().includes(needle))
      : sorted;
  }, [nodes, q]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  const pick = (n: ApiNode) => {
    onChange(n.id);
    setOpen(false);
    setQ("");
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, list.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (list[hi]) pick(list[hi]);
    } else if (e.key === "Escape") {
      e.stopPropagation(); // close the list, not the whole modal
      setOpen(false);
    }
  };

  return (
    <div ref={wrapRef} className="relative inline-block max-w-full">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setHi(0);
          setOpen((o) => !o);
        }}
        className="futura-medium flex max-w-full items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-[13px] text-soft-ivory"
      >
        {selected && <Avatar node={selected} size={22} />}
        <span className="text-soft-ivory/70">Connected to:</span>
        <strong className="truncate font-semibold">
          {selected ? nameOf(selected) : "Choose a person"}
        </strong>
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          aria-hidden
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+8px)] sm:left-0 z-20 w-[min(360px,78vw)] rounded-2xl bg-[#fdfaf5] p-2 text-[#1b0b14] shadow-xl">
          <input
            autoFocus
            value={q}
            onChange={(e) => {
              setHi(0);
              setQ(e.target.value);
            }}
            onKeyDown={onKeyDown}
            placeholder="Type to filter"
            aria-label="Filter people"
            className="mb-1 w-full rounded-xl bg-black/5 px-3 py-2.5 text-[14px] outline-none"
          />
          <ul role="listbox" className="fs-scroll max-h-64 overflow-y-auto">
            {list.length === 0 && (
              <li className="px-3 py-3 text-[13px] text-black/50">
                No one found.
              </li>
            )}
            {list.map((n, i) => (
              <li
                key={n.id}
                role="option"
                aria-selected={n.id === value}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(n)}
                className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-[14px] ${
                  i === hi ? "bg-black/8" : ""
                }`}
              >
                <Avatar node={n} />
                <span className="flex-1">{nameOf(n)}</span>
                {yearOf(n) && (
                  <span className="text-[12px] text-black/45">
                    b. {yearOf(n)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- Modal */

export default function AddPersonModal(props: Props) {
  return props.open ? <AddPersonForm {...props} /> : null;
}

function AddPersonForm({
  onClose,
  treeId,
  nodes,
  relationships,
  hasYouNode,
  defaultConnectedId,
  onCreated,
}: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [tab, setTab] = useState<"new" | "tree" | "existing">("new");
  const [matchId, setMatchId] = useState<string>();
  const [dismissedName, setDismissedName] = useState("");
  const [anchorId, setAnchorId] = useState(defaultConnectedId);
  const treePeople = useMemo(
    () =>
      nodes.map((node) => ({
        id: node.id,
        name: nameOf(node),
        years: node.birthDate ? String(yearOf(node)) : "",
      })),
    [nodes],
  );
  const anchor = treePeople.find((p) => p.id === anchorId) ?? treePeople[0];
  const [connectedId, setConnectedId] = useState<string | null>(
    defaultConnectedId,
  );
  const [relation, setRelation] = useState<Relation | null>("parent");
  const [subOption, setSubOption] = useState<string | null>("parent");
  const [parentKind, setParentKind] = useState<ParentKind>();
  const [parents, setParents] = useState<SiblingParent[]>([]);
  const [isSelf, setIsSelf] = useState(false);
  const [connect, setConnect] = useState(true); // false when "Unsure" is selected
  const [form, setForm] = useState<PersonForm>(emptyForm);
  const { firstName, lastName } = splitName(form);
  const lookupName =
    step === 1
      ? form.fullName.trim()
      : [firstName, lastName].filter(Boolean).join(" ");
  const nickname = step === 2 ? form.knownAs.trim() : "";
  const matchQuery = lookupName + "|" + nickname;
  const matches = useMemo(() => {
    if (dismissedName === matchQuery) return [];
    const byName = findNameMatches(nodes, lookupName);
    const byNickname = findNameMatches(nodes, nickname);
    return [...new Set([...byName, ...byNickname])];
  }, [nodes, lookupName, nickname, dismissedName, matchQuery]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const progress = useRef<Progress>({});
  const dialogRef = useRef<HTMLDivElement>(null);

  const [partial, setPartial] = useState(false);
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  useEffect(() => {
    dialogRef.current?.scrollTo(0, 0);
  }, [step, tab]);
  const connected = nodes.find((n) => n.id === connectedId) ?? null;
  const connectedFirst = connected ? nameOf(connected).split(" ")[0] : "them";
  const who = isSelf
    ? "You"
    : form.fullName.trim()
      ? form.fullName.trim().split(" ")[0]
      : "They";
  const baseNoun = relationNoun(relation, subOption);
  const noun =
    relation === "parent" && parentKind
      ? parentKind === "STEP"
        ? "step" + baseNoun
        : parentKinds[parentKind].toLowerCase() + " " + baseNoun
      : baseNoun;

  const pickRelation = (r: Relation) => {
    if (relation === r) return;
    setIsSelf(false);
    setRelation(r);
    setParents([]);
    setParentKind(undefined);
    setSubOption(DEFAULT_SUB_OPTION[r] ?? null);
  };

  const known = relationships.filter(
    (r) => r.type === "PARENT" && r.targetNodeId === connectedId,
  );
  const isKnown = (id: string) => known.some((r) => r.sourceNodeId === id);
  const details =
    relation === "sibling"
      ? { siblingParents: parents }
      : relation === "parent"
        ? { parentKind }
        : {};
  let parentError = "";
  if (relation === "sibling" && connectedId) {
    try {
      planSiblingParents(
        relationships,
        connectedId,
        "new",
        parents,
        getRelation("sibling").subOptions?.find(
          (option) => option.id === subOption,
        )?.label,
      );
    } catch (error) {
      parentError =
        error instanceof Error ? error.message : "Check the selected parents.";
    }
  }
  const selectStyle =
    "mt-1 block w-full rounded-xl border border-white/15 bg-[#301b26] px-3 py-2 text-sm text-white";
  const familyDetails =
    relation === "parent" ? (
      <fieldset className="mt-2">
        <legend className="mb-2 text-sm text-soft-ivory/75">
          Parent relationship
        </legend>
        <div className="flex flex-wrap gap-2">
          {(
            ["unknown", ...Object.keys(parentKinds)] as (
              | ParentKind
              | "unknown"
            )[]
          ).map((kind) => (
            <RelationshipChoice
              key={kind}
              label={kind === "unknown" ? "Unspecified" : parentKinds[kind]}
              help={parentHelp[kind]}
              selected={(parentKind ?? "unknown") === kind}
              onSelect={() =>
                setParentKind(kind === "unknown" ? undefined : kind)
              }
            />
          ))}
        </div>
      </fieldset>
    ) : relation === "sibling" ? (
      <fieldset className="mt-2 rounded-xl border border-white/10 px-3 pb-2 pt-1 text-sm">
        <legend className="px-1">Sibling&rsquo;s parents</legend>
        <p className="text-xs text-soft-ivory/70">
          Choose parents from the tree. Leave unknown parents blank.
        </p>
        <div className="mt-1.5 grid gap-3 sm:grid-cols-2">
          {(["Mother", "Father"] as const).map((role) => {
            const selected = parents.find((p) => p.role === role);
            const others = parents.filter((p) => p.role !== role);
            return (
              <div key={role}>
                <label>
                  {role}
                  <select
                    className={selectStyle}
                    value={selected?.id ?? ""}
                    onChange={(event) => {
                      const id = event.target.value;
                      setParents(
                        id
                          ? [
                              ...others,
                              {
                                id,
                                role,
                                shared: isKnown(id) || subOption === "full",
                              },
                            ]
                          : others,
                      );
                    }}
                  >
                    <option value="">Unknown / add later</option>
                    {nodes
                      .filter(
                        (n) =>
                          n.id !== connectedId &&
                          !others.some((p) => p.id === n.id) &&
                          !known.some(
                            (r) =>
                              r.sourceNodeId === n.id &&
                              r.label &&
                              r.label !== role,
                          ),
                      )
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {nameOf(n)}
                          {yearOf(n) ? " (" + yearOf(n) + ")" : ""}
                          {isKnown(n.id) ? " (shared)" : ""}
                        </option>
                      ))}
                  </select>
                </label>
                {selected && (
                  <label className="mt-1 flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={selected.shared}
                      disabled={isKnown(selected.id) || subOption === "full"}
                      onChange={(event) =>
                        setParents([
                          ...others,
                          { ...selected, shared: event.target.checked },
                        ])
                      }
                    />
                    Also {connectedFirst}&rsquo;s {role.toLowerCase()}
                  </label>
                )}
              </div>
            );
          })}
        </div>
        {parentError && (
          <p role="alert" className="mt-2 text-rose-300">
            {parentError}
          </p>
        )}
      </fieldset>
    ) : null;
  const changeOption = (option: string) => {
    if (option === subOption) return;
    setSubOption(option);
    if (relation === "sibling" && option === "full")
      setParents(parents.map((p) => ({ ...p, shared: true })));
  };

  const willConnect = connect && !!relation && !!connectedId;

  const note = isSelf
    ? "Your node will be added to unplaced people. Connect it to your family whenever you're ready."
    : !willConnect
      ? "They'll be added to unplaced people."
      : null;

  const submit = async (skipConnection = false) => {
    if (!skipConnection && willConnect && parentError) return;
    const found = validatePerson(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    const plan =
      !skipConnection && willConnect
        ? {
            ...details,
            relation: relation!,
            subOption,
            connectedId: connectedId!,
          }
        : null;

    setSubmitting(true);
    setError(null);
    try {
      await createPerson(treeId, form, plan, progress.current, isSelf);
      onCreated(progress.current.nodeId!, !!plan);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Something went wrong.";
      setPartial(!!progress.current.nodeId);
      const addedMessage = isSelf
        ? "You were"
        : who === "They"
          ? "They were"
          : `${who} was`;
      setError(
        progress.current.nodeId
          ? `${addedMessage} added, but a later step failed: ${msg} ${
              isSelf
                ? "Your node is in unplaced people until this works. Retry, or keep it as it is."
                : "They're in unplaced people until this works. Retry, or keep them as they are."
            }`
          : `Couldn't add this person: ${msg}`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  // After a partial failure "Keep as unplaced" just finishes with what exists.
  const choosing = step === 1 || tab !== "new";
  const [treeName, setTreeName] = useState("");
  const [visited, setVisited] = useState(false);
  const [othersOpen, setOthersOpen] = useState(false);
  const namePrompt =
    partial || submitting || (step === 2 && isSelf) ? null : matches.length >
      0 ? (
      <section
        aria-label="Possible matches"
        className="mt-3 rounded-2xl border border-[#b4506f]/50 bg-[#401529]/60 p-4 text-sm"
      >
        <div className="flex items-start gap-3">
          <span
            aria-hidden
            className="mt-1 shrink-0 text-[#efadc2] motion-safe:animate-bounce motion-safe:[animation-iteration-count:3]"
          >
            <LuPointer size={21} className="rotate-90" />
          </span>
          <div>
            <p role="status" className="font-semibold text-white">
              {matches.length === 1
                ? "Someone with a similar name is already in your tree."
                : "These people are already in your tree."}
            </p>
            <p className="mt-1 text-soft-ivory/75">
              {nodes.length > 1
                ? "Do you want to connect them or create a new person?"
                : "This person is already in your tree. Create a new profile only if this is someone else."}
            </p>
          </div>
        </div>
        <ul className="fs-scroll my-2 max-h-40 divide-y divide-white/10 overflow-y-auto overscroll-contain">
          {matches.map((node) => (
            <li key={node.id} className="flex items-center gap-3 py-2">
              <Avatar node={node} size={34} />
              <div className="min-w-0 flex-1">
                <p className="break-words text-white">{nameOf(node)}</p>
                <p className="text-xs text-soft-ivory/65">
                  {[
                    node.nickname && node.nickname !== nameOf(node)
                      ? node.nickname
                      : null,
                    yearOf(node) ? "b. " + yearOf(node) : null,
                    node.birthPlace,
                  ]
                    .filter(Boolean)
                    .join(" ? ")}
                </p>
              </div>
              {nodes.length > 1 && (
                <button
                  type="button"
                  aria-label={"Connect " + nameOf(node)}
                  className="shrink-0 rounded-full border border-[#d47897]/60 px-4 py-2 text-white hover:bg-[#762647]"
                  onClick={() => {
                    const firstId = connected?.id ?? node.id;
                    setAnchorId(firstId);
                    setMatchId(firstId === node.id ? undefined : node.id);
                    setTab("tree");
                  }}
                >
                  Connect
                </button>
              )}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="underline underline-offset-4 hover:text-white"
          onClick={() => setDismissedName(matchQuery)}
        >
          Create a new person
        </button>
      </section>
    ) : (
      <button
        type="button"
        className="mt-2 inline-flex items-center gap-2 text-sm text-[#efadc2] underline underline-offset-4 hover:text-white"
        onClick={() => {
          setAnchorId(connectedId);
          setMatchId(undefined);
          setTab("tree");
        }}
      >
        <LuNetwork aria-hidden /> Connect someone already in this tree
      </button>
    );
  const onSkip = () =>
    partial ? onCreated(progress.current.nodeId!, false) : submit(true);

  return (
    <div
      className="fixed inset-0 z-[2200] grid place-items-center bg-black/60 p-2 sm:p-4 backdrop-blur-sm"
      onMouseDown={(e) =>
        e.target === e.currentTarget && !submitting && onClose()
      }
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={
          tab === "existing" ? "invite-person-title" : "add-person-title"
        }
        tabIndex={-1}
        onKeyDown={(e) =>
          e.key === "Escape" &&
          !e.currentTarget.querySelector(":popover-open") &&
          !submitting &&
          onClose()
        }
        className={`futura-medium fs-scroll relative max-h-[calc(100dvh-2rem)] w-full min-w-0 overflow-y-auto overscroll-contain rounded-[24px] border border-white/10 bg-[#1b0b14] p-4 text-soft-ivory outline-none ${choosing ? "max-w-[760px] min-h-[min(532px,calc(100dvh-2rem))] sm:min-h-[min(551px,calc(100dvh-2rem))] sm:p-[34px]" : "max-w-[1180px] sm:px-6 sm:py-3"}`}
      >
        {/* progress */}
        <div
          className={
            choosing ? "mb-2" : "mb-1 flex items-center justify-between gap-3"
          }
        >
          {choosing ? (
            <p className="mb-3 flex h-5 items-center gap-2 pr-10 text-sm uppercase tracking-[0.13em]">
              {tab === "existing" ? (
                <>
                  <LuNetwork aria-hidden className="shrink-0" />
                  <span className="truncate">{treeName || "Family tree"}</span>
                </>
              ) : (
                "Choose the connection"
              )}
            </p>
          ) : (
            <div
              className="hidden gap-2 sm:flex"
              aria-label={`Step ${step} of 2`}
            >
              <span className="h-[3px] w-14 rounded bg-white" />
              <span
                className={`h-[3px] w-14 rounded ${step === 2 ? "bg-white" : "bg-white/25"}`}
              />
            </div>
          )}
          <div className="ml-auto flex items-center gap-3 sm:gap-6">
            <div
              role="tablist"
              className={
                choosing
                  ? "flex w-full border-b border-white/10"
                  : "flex min-w-0 gap-2 sm:gap-6 border-b border-white/10"
              }
            >
              {(
                [
                  ["new", "New person"],
                  ["tree", "In this tree"],
                  ["existing", "Already on Family Script"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={tab === id}
                  disabled={submitting}
                  type="button"
                  onClick={() => {
                    if (tab !== id) {
                      if (id === "existing") setVisited(true);
                      if (id === "tree") setMatchId(undefined);
                      setTab(id);
                    }
                  }}
                  className={`-mb-px border-b pb-2 text-xs sm:text-base ${choosing ? "px-2 sm:px-4 sm:pb-3" : ""} ${
                    tab === id
                      ? "border-[#b4506f] text-white"
                      : "border-transparent text-soft-ivory/55"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              disabled={submitting}
              className={`grid size-11 place-items-center rounded-full hover:bg-white/10 disabled:opacity-40 ${choosing ? "absolute right-2 top-2 bg-black/20 sm:right-3 sm:top-3" : "bg-white/5"}`}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden
              >
                <path d="M6 6l12 12M18 6 6 18" />
              </svg>
            </button>
          </div>
        </div>
        {visited && (
          <div hidden={tab !== "existing"}>
            <ShareTreeInvitationPanel
              treeId={treeId}
              compact={{
                onClose,
                onTreeName: setTreeName,
                onSending: setSubmitting,
              }}
            />
          </div>
        )}
        {tab === "tree" && (
          <section className="space-y-4">
            <div>
              <h2
                id="add-person-title"
                className="text-[28px] leading-tight text-white sm:text-[34px]"
              >
                Connect people in this tree
              </h2>
              <p className="mt-1 text-sm text-soft-ivory/70">
                Choose two people already in your tree. This won?t create a new
                profile or send an invitation.
              </p>
            </div>
            {anchor && treePeople.length > 1 ? (
              <>
                <fieldset disabled={submitting} className="min-w-0">
                  <ConnectedToSelect
                    nodes={nodes}
                    value={anchor.id}
                    onChange={(id) => {
                      setAnchorId(id);
                      setMatchId(undefined);
                    }}
                  />
                </fieldset>
                <AddRelationshipForm
                  key={anchor.id}
                  initialPersonId={matchId}
                  person={anchor}
                  people={treePeople.filter((p) => p.id !== anchor.id)}
                  rels={relationships}
                  busy={submitting}
                  onCancel={onClose}
                  onSave={async (link) => {
                    setSubmitting(true);
                    try {
                      await createTreeConnection(treeId, link);
                      const otherId =
                        link.sourceNodeId === anchor.id
                          ? link.targetNodeId
                          : link.sourceNodeId;
                      onCreated(otherId, true);
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                />
              </>
            ) : (
              <div className="rounded-2xl border border-white/10 p-5">
                <p>
                  You need at least two people in your tree to add a
                  relationship.
                </p>
                <button
                  type="button"
                  className="mt-4 rounded-full bg-[#79153d] px-5 py-3"
                  onClick={() => setTab("new")}
                >
                  Add a new person
                </button>
              </div>
            )}
          </section>
        )}
        {tab !== "new" ? null : step === 2 ? (
          <>
            <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">
              {isSelf ? "Set up your node" : "Add what you know"}
            </p>
            <h2
              id="add-person-title"
              className="mb-2 mt-1 text-[26px] leading-tight"
            >
              {isSelf ? "Add your details." : "Give this branch a name."}
            </h2>
            {willConnect && (
              <div className="mb-4">
                <RelationPicker
                  name={connectedFirst}
                  relation={relation}
                  subOption={subOption}
                  onSubOptionChange={changeOption}
                >
                  {familyDetails}
                </RelationPicker>
              </div>
            )}
            <AddPersonDetails
              treeId={treeId}
              form={form}
              namePrompt={namePrompt}
              setForm={(next) => {
                if (
                  next.fullName !== form.fullName ||
                  next.lastNameExtra !== form.lastNameExtra ||
                  next.knownAs !== form.knownAs
                )
                  setDismissedName("");
                setForm(next);
              }}
              errors={errors}
              submitting={submitting}
              error={error}
              partial={partial}
              note={note}
              canSkip={willConnect || partial}
              onBack={() => setStep(1)}
              onSkip={onSkip}
              onSubmit={() => submit(false)}
            />
          </>
        ) : (
          <>
            <h2
              id="add-person-title"
              className="mb-5 text-[28px] leading-tight text-white sm:text-[34px]"
            >
              Who are you adding?
            </h2>
            <label className="block text-sm font-semibold">
              Name of the connection
              <input
                value={form.fullName}
                onChange={(event) => {
                  const fullName = event.target.value;
                  setDismissedName("");
                  setForm({ ...form, fullName });
                }}
                placeholder="Name or nickname"
                className="mt-2 block h-12 w-full rounded-xl border border-white/20 bg-black/10 px-4 font-normal placeholder:text-soft-ivory/85 focus:border-[#b4506f] focus:outline-none"
              />
            </label>

            {namePrompt}

            <fieldset className="mt-5">
              <legend className="mb-1 text-[15px]">
                How they&rsquo;re connected.
              </legend>
              <div className="grid max-w-[552px] grid-cols-4 gap-2">
                {(["parent", "partner", "child", "others"] as const).map(
                  (id) => {
                    const active =
                      id === "others"
                        ? othersOpen
                        : !othersOpen && relation === id;
                    const Icon = id === "partner" ? LuSparkles : LuNetwork;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setOthersOpen(id === "others");
                          if (id !== "others") {
                            pickRelation(id);
                            if (id === "partner" && relation !== id)
                              setSubOption("partnered");
                          }
                        }}
                        className={`flex h-[76px] flex-col items-center justify-center gap-1 rounded-[10px] border text-xs capitalize sm:text-[13px] ${
                          active
                            ? "border-[#70203e] bg-[#341927] text-white"
                            : "border-white/10 hover:bg-white/5"
                        }`}
                      >
                        <span
                          className={`grid size-[30px] place-items-center rounded-full ${active ? "bg-black/40" : ""}`}
                        >
                          <Icon size={14} aria-hidden />
                        </span>
                        {id}
                      </button>
                    );
                  },
                )}
              </div>
              {othersOpen && (
                <div className="mt-3 flex gap-3 text-sm">
                  <button
                    type="button"
                    aria-pressed={relation === "sibling"}
                    className="rounded-full border border-white/20 px-4 py-2 aria-pressed:bg-[#591632]"
                    onClick={() => pickRelation("sibling")}
                  >
                    Sibling
                  </button>
                  {!hasYouNode && (
                    <button
                      type="button"
                      className="underline underline-offset-4"
                      onClick={() => {
                        setIsSelf(true);
                        setRelation(null);
                        setSubOption(null);
                        setConnect(false);
                        setStep(2);
                      }}
                    >
                      Add myself
                    </button>
                  )}
                </div>
              )}
            </fieldset>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
              <ConnectedToSelect
                nodes={nodes}
                value={connectedId}
                onChange={(id) => {
                  setConnectedId(id);
                  setParents([]);
                }}
              />
              <p aria-live="polite" className="[overflow-wrap:anywhere]">
                {connected &&
                  relation &&
                  (!othersOpen || relation === "sibling") &&
                  `${who} will be ${connectedFirst}’s ${noun}.`}
              </p>
            </div>
            <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-[18px]">
              <button
                type="button"
                className="text-[15px] underline underline-offset-4"
                onClick={() => {
                  setIsSelf(false);
                  setConnect(false);
                  setStep(2);
                }}
              >
                Skip for now
              </button>
              <button
                type="button"
                disabled={
                  !connected ||
                  !relation ||
                  (othersOpen && relation !== "sibling")
                }
                onClick={() => {
                  setIsSelf(false);
                  setConnect(true);
                  setStep(2);
                }}
                className="flex h-11 items-center gap-3 rounded-full bg-[#500522] px-5 text-[15px] font-semibold text-white hover:bg-[#691033] disabled:opacity-40"
              >
                Continue <span aria-hidden>&rarr;</span>
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
