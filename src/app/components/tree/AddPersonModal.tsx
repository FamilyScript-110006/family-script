"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  DEFAULT_SUB_OPTION,
  RELATIONS,
  buildRelationshipPayload,
  getRelation,
  relationNoun,
  type Relation,
} from "@/lib/tree/relation-map";
import {
  createPerson,
  emptyForm,
  validatePerson,
  type FormErrors,
  type PersonForm,
  type Progress,
} from "@/lib/tree/person-api";
import type { ApiNode } from "@/lib/tree/types";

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
  /** Whether the signed-in user already has a linked node in this tree. */
  hasYouNode: boolean;
  /** Selected node on the canvas, else the logged-in user's node. */
  defaultConnectedId: string | null;
  initialTab?: "new" | "existing";
  initialExistingNodeId?: string | null;
  /** Called after the person was created; the parent reloads the tree and focuses them. */
  onCreated: (nodeId: string, connected: boolean) => void;
};

const nameOf = (n: ApiNode) => n.displayName?.trim() || `${n.firstName} ${n.lastName}`.trim();
const yearOf = (n: ApiNode) => (n.birthDate ? new Date(n.birthDate).getFullYear() : null);

function Avatar({ node, size = 28 }: { node: ApiNode; size?: number }) {
  return node.avatarUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={node.avatarUrl}
      alt=""
      width={size}
      height={size}
      className="rounded-full object-cover"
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
  onChange,
  onSubOptionChange,
  onUnsure,
}: {
  relation: Relation | null;
  subOption: string | null;
  onChange: (relation: Relation) => void;
  onSubOptionChange: (option: string) => void;
  onUnsure?: () => void;
}) {
  const definition = relation ? getRelation(relation) : null;

  return (
    <>
      <div role="radiogroup" aria-label="Relation" className="grid grid-cols-3 gap-3">
        {RELATIONS.map((r) => {
          const active = relation === r.id;
          return (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(r.id)}
              className={`flex h-[94px] flex-col items-center justify-center gap-3 rounded-xl border text-[14px] transition-colors ${
                active
                  ? "border-[#b4506f] bg-[#4a1230]/60"
                  : "border-white/12 bg-white/[0.03] hover:bg-white/[0.07]"
              }`}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
                <circle cx="12" cy="5" r="2" />
                <circle cx="6" cy="19" r="2" />
                <circle cx="18" cy="19" r="2" />
                <path d="M12 7v4M12 11 6 17M12 11l6 6" />
              </svg>
              {r.label}
            </button>
          );
        })}
      </div>
      {onUnsure && (
        <button
          type="button"
          onClick={onUnsure}
          className="mt-3 flex w-full items-center justify-between rounded-xl border border-dashed border-white/20 px-4 py-3 text-left transition-colors hover:border-[#b4506f]/60 hover:bg-white/[0.04]"
        >
          <span>
            <span className="block text-[14px]">Unsure</span>
            <span className="mt-1 block text-[12px] text-soft-ivory/55">
              Add them to the unplaced list until you know who to connect them to.
            </span>
          </span>
          <span aria-hidden className="text-[18px]">?</span>
        </button>
      )}
      {definition?.subOptions && (
        <div className="flex flex-wrap gap-2 pt-4" role="radiogroup" aria-label="Type of connection">
          {definition.subOptions.map((option) => (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={subOption === option.id}
              onClick={() => onSubOptionChange(option.id)}
              className={`rounded-full border px-4 py-2 text-[13px] transition-colors ${
                subOption === option.id
                  ? "border-[#b4506f] bg-[#4a1230]/60 text-white"
                  : "border-white/15 text-soft-ivory/80 hover:bg-white/5"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      )}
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
    const sorted = [...nodes].sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
    return needle ? sorted.filter((n) => nameOf(n).toLowerCase().includes(needle)) : sorted;
  }, [nodes, q]);

  useEffect(() => setHi(0), [q, open]);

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
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="futura-medium flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-4 py-2.5 text-[13px] text-soft-ivory"
      >
        {selected && <Avatar node={selected} size={22} />}
        <span className="text-soft-ivory/70">Connected to:</span>
        <strong className="font-semibold">{selected ? nameOf(selected) : "Choose a person"}</strong>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 top-[calc(100%+8px)] z-20 w-[360px] rounded-2xl bg-[#fdfaf5] p-2 text-[#1b0b14] shadow-xl">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Type to filter"
            aria-label="Filter people"
            className="mb-1 w-full rounded-xl bg-black/5 px-3 py-2.5 text-[14px] outline-none"
          />
          <ul role="listbox" className="fs-scroll max-h-64 overflow-y-auto">
            {list.length === 0 && <li className="px-3 py-3 text-[13px] text-black/50">No one found.</li>}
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
                {yearOf(n) && <span className="text-[12px] text-black/45">b. {yearOf(n)}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------- Modal */

export default function AddPersonModal({
  open,
  onClose,
  treeId,
  nodes,
  hasYouNode,
  defaultConnectedId,
  initialTab = "new",
  initialExistingNodeId = null,
  onCreated,
}: Props) {
  const [step, setStep] = useState<1 | 2>(1);
  const [tab, setTab] = useState<"new" | "existing">("new");
  const [connectedId, setConnectedId] = useState<string | null>(defaultConnectedId);
  const [relation, setRelation] = useState<Relation | null>("parent");
  const [subOption, setSubOption] = useState<string | null>(null);
  const [isSelf, setIsSelf] = useState(false);
  const [connect, setConnect] = useState(true); // false when "Unsure" is selected
  const [existingNodeId, setExistingNodeId] = useState<string | null>(null);
  const [existingError, setExistingError] = useState<string | null>(null);

  const [form, setForm] = useState<PersonForm>(emptyForm);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const progress = useRef<Progress>({});
  const dialogRef = useRef<HTMLDivElement>(null);

  // reset every time the modal opens
  useEffect(() => {
    if (!open) return;
    setStep(1);
    setTab(initialTab);
    setConnectedId(defaultConnectedId);
    setRelation("parent");
    setSubOption(null);
    setIsSelf(false);
    setConnect(true);
    setExistingNodeId(initialExistingNodeId);
    setExistingError(null);
    setForm(emptyForm);
    setErrors({});
    setError(null);
    setSubmitting(false);
    progress.current = {};
    dialogRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open) return null;

  const connected = nodes.find((n) => n.id === connectedId) ?? null;
  const connectedFirst = connected ? nameOf(connected).split(" ")[0] : "them";
  const who = isSelf
    ? "You"
    : form.fullName.trim()
      ? form.fullName.trim().split(" ")[0]
      : "They";
  const noun = relationNoun(relation, subOption);

  const pickRelation = (r: Relation) => {
    setIsSelf(false);
    setRelation(r);
    setSubOption(DEFAULT_SUB_OPTION[r] ?? null);
  };

  const canContinue = !!connectedId && !!relation;
  const partial = !!progress.current.nodeId;
  const willConnect = connect && !!relation && !!connectedId;

  const note = isSelf
    ? "Your node will be added to unplaced people. Connect it to your family whenever you're ready."
    : !willConnect
      ? "They'll be added to unplaced people. Drag them onto a branch whenever you're ready."
      : null;

  const submit = async (skipConnection = false) => {
    const found = validatePerson(form);
    setErrors(found);
    if (Object.keys(found).length) return;

    const plan =
      !skipConnection && willConnect
        ? {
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
      const addedMessage = isSelf ? "You were" : who === "They" ? "They were" : `${who} was`;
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
  const connectExistingNode = async () => {
    if (!existingNodeId || !relation || !connectedId) return;
    setSubmitting(true);
    setExistingError(null);
    try {
      const payload = buildRelationshipPayload({
        relation,
        subOption,
        connectedId,
        newId: existingNodeId,
      });
      if (!payload) throw new Error("That relationship cannot be added directly.");
      const response = await fetch(`/api/trees/${encodeURIComponent(treeId)}/relationships`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) throw new Error(result?.message ?? "Could not connect this person.");
      onCreated(existingNodeId, true);
    } catch (error) {
      setExistingError(error instanceof Error ? error.message : "Could not connect this person.");
    } finally {
      setSubmitting(false);
    }
  };

  const onSkip = () => (partial ? onCreated(progress.current.nodeId!, false) : submit(true));
  const connectedNode = nodes.find((node) => node.id === connectedId) ?? null;
  const nodeLinkPlan =
    connectedId && relation
      ? { connectedId, relation, subOption }
      : null;

  return (
    <div
      className="fixed inset-0 z-[2200] grid place-items-center bg-black/60 p-4 pt-24 backdrop-blur-sm"
      onMouseDown={(e) => e.target === e.currentTarget && !submitting && onClose()}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-person-title"
        tabIndex={-1}
        onKeyDown={(e) => e.key === "Escape" && !submitting && onClose()}
        className="futura-medium fs-scroll relative max-h-[calc(100dvh_-_7rem)] w-full max-w-[850px] overflow-y-auto rounded-[28px] border border-white/10 bg-[#1b0b14]/95 p-8 text-soft-ivory outline-none"
      >
        {/* progress */}
        <div className="mb-8 flex gap-2" aria-label={`Step ${step} of 2`}>
          <span className="h-[3px] w-14 rounded bg-white" />
          <span className={`h-[3px] w-14 rounded ${step === 2 ? "bg-white" : "bg-white/25"}`} />
        </div>

        {/* tabs + close */}
        <div className="absolute right-8 top-8 flex items-center gap-6">
          <div role="tablist" className="flex gap-8 border-b border-white/10">
            {(
              [
                ["new", "New person"],
                ["existing", "Already on Family Script"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                type="button"
                onClick={() => setTab(id)}
                className={`-mb-px border-b pb-3 text-[16px] ${
                  tab === id ? "border-[#b4506f] text-white" : "border-transparent text-soft-ivory/55"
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
            className="grid h-10 w-10 place-items-center rounded-full bg-white/5 hover:bg-white/10 disabled:opacity-40"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>

        {tab === "existing" ? (
          <div className="py-10">
            <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">Already on Family Script</p>
            <h2 id="add-person-title" className="mb-6 mt-3 text-[38px] leading-tight">
              Connect or invite someone.
            </h2>
            <NodeLinkInvitationPanel
              treeId={treeId}
              plan={nodeLinkPlan}
              connectedName={connectedNode ? nameOf(connectedNode) : null}
              relationText={relationNoun(relation, subOption)}
            />
            <details className="mb-7 rounded-2xl border border-white/10 bg-white/[0.025] p-5">
              <summary className="cursor-pointer text-sm text-soft-ivory/75">
                Invite a collaborator to this tree instead
              </summary>
              <div className="mt-4">
                <ShareTreeInvitationPanel treeId={treeId} />
              </div>
            </details>
            <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">In this tree</p>
            <h3 className="mb-6 mt-3 text-[24px] leading-tight">
              Connect someone already in this tree.
            </h3>
            <p className="mb-3 text-[14px] text-soft-ivory/70">Choose how they are related to {connectedFirst}.</p>
            <RelationPicker
              relation={relation}
              subOption={subOption}
              onChange={pickRelation}
              onSubOptionChange={setSubOption}
            />
            <div className="grid max-h-[420px] grid-cols-2 gap-3 overflow-y-auto pr-1 max-sm:grid-cols-1">
              {nodes
                .filter((node) => node.id !== connectedId)
                .map((node) => {
                  const name = node.displayName?.trim() || [node.firstName, node.lastName].filter(Boolean).join(" ");
                  return (
                    <button
                      key={node.id}
                      type="button"
                      onClick={() => setExistingNodeId(node.id)}
                      className={`flex items-center gap-3 rounded-xl border p-4 text-left text-[15px] transition-colors ${
                        existingNodeId === node.id
                          ? "border-[#b4506f] bg-[#4a1230]/60 text-white"
                          : "border-white/12 bg-white/[0.03] text-soft-ivory/85 hover:bg-white/[0.07]"
                      }`}
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#5a1b3a] text-sm">
                        {name.charAt(0).toUpperCase()}
                      </span>
                      <span>{name}</span>
                    </button>
                  );
                })}
            </div>
            {existingError && <p role="alert" className="mt-4 text-[14px] text-[#f0a3b8]">{existingError}</p>}
            <div className="mt-8 flex justify-end gap-3 border-t border-white/10 pt-6">
              <button type="button" onClick={onClose} className="rounded-full border border-white/20 px-6 py-3 text-[16px]">Cancel</button>
              <button type="button" disabled={!existingNodeId || !connectedId || !relation || submitting} onClick={connectExistingNode} className="rounded-full bg-[#4a1230] px-7 py-3.5 text-[16px] text-white disabled:opacity-40">
                {submitting ? "Connecting…" : "Connect person"}
              </button>
            </div>
          </div>
        ) : step === 2 ? (
          <>
            <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">
              {isSelf ? "Set up your node" : "Add what you know"}
            </p>
            <h2 id="add-person-title" className="mb-8 mt-3 text-[38px] leading-tight">
              {isSelf ? "Add your details." : "Give this branch a name."}
            </h2>
            <AddPersonDetails
              treeId={treeId}
              form={form}
              setForm={setForm}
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
            <p className="text-[12px] uppercase tracking-[0.18em] text-soft-ivory/55">Choose the connection</p>
            <h2 id="add-person-title" className="mt-3 text-[38px] leading-tight">
              Who are you adding?
            </h2>
            <p className="mt-2 text-[16px] text-soft-ivory/75">Start with how they&rsquo;re connected.</p>

            <button
              type="button"
              disabled={hasYouNode}
              onClick={() => {
                setIsSelf(true);
                setRelation(null);
                setSubOption(null);
                setConnect(false);
                setStep(2);
              }}
              className={`mt-6 flex w-full items-center justify-between rounded-xl border px-5 py-4 text-left transition-colors ${
                hasYouNode
                  ? "cursor-not-allowed border-white/10 bg-white/[0.02] text-soft-ivory/35"
                  : "border-[#b4506f]/60 bg-[#4a1230]/35 text-white hover:bg-[#4a1230]/60"
              }`}
            >
              <span>
                <span className="block text-[15px]">Add YOU node</span>
                <span className="mt-1 block text-[12px] text-soft-ivory/55">
                  {hasYouNode ? "Your node already exists in this tree." : "Create a node linked to your account."}
                </span>
              </span>
              <span className="text-[12px] uppercase tracking-[0.18em]">You</span>
            </button>

            <div className="mt-6">
              <ConnectedToSelect nodes={nodes} value={connectedId} onChange={setConnectedId} />
            </div>

            {/* relation tiles */}
            <div className="mt-6">
              <RelationPicker
                relation={relation}
                subOption={subOption}
                onChange={pickRelation}
                onSubOptionChange={setSubOption}
                onUnsure={() => {
                  setIsSelf(false);
                  setRelation(null);
                  setSubOption(null);
                  setConnect(false);
                  setStep(2);
                }}
              />
            </div>

            {/* preview */}
            <div className="mt-6 grid h-[110px] place-items-center rounded-xl border border-white/10 bg-white/[0.02] px-6 text-center text-[17px]" aria-live="polite">
              <span>
                {who} will be {connectedFirst}&rsquo;s {noun}.
              </span>
            </div>

            {/* footer */}
            <div className="mt-8 flex items-center justify-end border-t border-white/10 pt-6">
              <button
                type="button"
                disabled={!canContinue}
                onClick={() => {
                  setConnect(true);
                  setStep(2);
                }}
                className="flex items-center gap-2 rounded-full bg-[#4a1230] px-7 py-3.5 text-[16px] text-white disabled:opacity-40"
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
