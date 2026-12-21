"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { relationNoun, type Relation } from "@/lib/tree/relation-map";

type InvitationDetails = {
  id: string;
  kind: "TREE_MEMBER" | "NODE_LINK";
  treeId: string;
  treeName: string;
  invitedByName: string;
  connectedNodeName: string | null;
  connectionRelation: string | null;
  connectionSubOption: string | null;
  profileName: string;
  grantedRole?: "VIEWER" | "EDITOR" | "ADMIN" | "OWNER" | "CONTRIBUTOR";
  members: Array<{ id: string; name: string }>;
};

type AccessLevel = "VIEWER_FULL" | "VIEWER_LIMITED" | "EDITOR";
type Audience = "REQUESTER" | "SELECTED" | "CURRENT_MEMBERS";

function isInvitationDetails(value: unknown): value is InvitationDetails {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === "string" &&
    (record.kind === "TREE_MEMBER" || record.kind === "NODE_LINK") &&
    typeof record.treeId === "string" &&
    typeof record.treeName === "string" &&
    typeof record.invitedByName === "string" &&
    typeof record.profileName === "string" &&
    Array.isArray(record.members) &&
    record.members.every(
      (member) =>
        member &&
        typeof member === "object" &&
        typeof (member as Record<string, unknown>).id === "string" &&
        typeof (member as Record<string, unknown>).name === "string",
    )
  );
}

export default function AcceptTreeInvitation({ token }: { token: string }) {
  const router = useRouter();
  const [details, setDetails] = useState<InvitationDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [accessLevel, setAccessLevel] = useState<AccessLevel>("VIEWER_FULL");
  const [audience, setAudience] = useState<Audience>("REQUESTER");
  const [depth, setDepth] = useState(2);
  const [recipientIds, setRecipientIds] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    void fetch(`/api/trees/invitations/${encodeURIComponent(token)}`, {
      credentials: "same-origin",
    })
      .then(async (response) => {
        const json = await response.json().catch(() => null);
        if (!response.ok) throw new Error(json?.message ?? "Could not load this invitation.");
        if (!isInvitationDetails(json?.data)) {
          throw new Error("Invitation details are unavailable. Reload the page to try again.");
        }
        return json.data;
      })
      .then((invitation) => {
        if (active) setDetails(invitation);
      })
      .catch((caught: unknown) => {
        if (active) setError(caught instanceof Error ? caught.message : "Could not load this invitation.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  async function acceptInvitation() {
    if (!details) return;
    setSubmitting(true);
    setError("");

    try {
      const body =
        details.kind === "NODE_LINK"
          ? {
              accessLevel,
              audience,
              ...(accessLevel === "VIEWER_LIMITED" ? { maxGenerationDepth: depth } : {}),
              recipientIds: audience === "SELECTED" ? recipientIds : [],
            }
          : {};
      const response = await fetch(
        `/api/trees/invitations/${encodeURIComponent(token)}/accept`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const json = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(json?.message ?? "Could not accept this invitation.");
      }

      const treeId = json?.data?.treeId;
      if (typeof treeId !== "string") {
        throw new Error("Invitation accepted, but the tree could not be opened.");
      }

      router.replace(`/tree?treeId=${encodeURIComponent(treeId)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not accept this invitation.");
    } finally {
      setSubmitting(false);
    }
  }

  async function declineInvitation() {
    setSubmitting(true);
    setError("");
    try {
      const response = await fetch(
        `/api/trees/invitations/${encodeURIComponent(token)}/decline`,
        { method: "POST", credentials: "same-origin" },
      );
      const json = await response.json().catch(() => null);
      if (!response.ok) throw new Error(json?.message ?? "Could not decline this invitation.");
      router.replace("/tree");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not decline this invitation.");
    } finally {
      setSubmitting(false);
    }
  }

  const toggleRecipient = (userId: string) => {
    setRecipientIds((current) =>
      current.includes(userId)
        ? current.filter((id) => id !== userId)
        : [...current, userId],
    );
  };

  const isNodeLink = details?.kind === "NODE_LINK";
  const requestedRelation =
    details?.connectionRelation &&
    relationNoun(
      details.connectionRelation as Relation,
      details.connectionSubOption,
    );
  const canAccept =
    !submitting &&
    (audience !== "SELECTED" || recipientIds.length > 0);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#180a12] px-5 py-10 text-soft-ivory">
      <section className="w-full max-w-2xl rounded-2xl border border-white/10 bg-[#24101b] p-8 shadow-2xl sm:p-10">
        <h1 className="mt-4 font-serif text-3xl">
          {isNodeLink ? "Review profile link request" : "Join a family tree"}
        </h1>

        {loading ? (
          <p className="mt-5 text-sm text-soft-ivory/70">Loading invitation&hellip;</p>
        ) : details ? (
          <>
            <p className="mt-4 text-sm leading-6 text-soft-ivory/75">
              <strong>{details.invitedByName}</strong> invited you to {isNodeLink ? "appear as a person in" : "join"}{" "}
              <strong>{details.treeName}</strong>
              {isNodeLink && details.connectedNodeName && requestedRelation
                ? ` as a ${requestedRelation} of ${details.connectedNodeName}`
                : ""}
              .
            </p>

            {isNodeLink ? (
              <div className="mt-6 space-y-6">
                <p className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm leading-6 text-soft-ivory/75">
                  Your profile name, <strong>{details.profileName}</strong>, will be used for your node.
                  Your own tree stays unchanged; this relationship is recorded only in the inviter&rsquo;s tree.
                  Your relatives remain separate records and are only shown to the recipients you choose.
                </p>
                <p className="text-sm leading-6 text-soft-ivory/75">
                  If you approve, you receive{" "}
                  <strong>{details.grantedRole === "EDITOR" ? "Editor" : "Viewer"}</strong>{" "}
                  access to {details.treeName}. You choose separately who can view your tree below.
                  After approval, you&rsquo;ll open their tree and can switch between trees you can access.
                </p>

                <fieldset>
                  <legend className="mb-3 text-sm font-semibold">What access do you grant?</legend>
                  <div className="space-y-2">
                    {([
                      ["VIEWER_FULL", "Full viewer", "They can view your full tree."],
                      ["VIEWER_LIMITED", "Generation-limited viewer", "They can only view nearby generations."],
                      ["EDITOR", "Full editor", "They can view and edit your full tree."],
                    ] as const).map(([value, label, description]) => (
                      <label key={value} className="flex cursor-pointer gap-3 rounded-xl border border-white/10 p-3">
                        <input
                          type="radio"
                          name="access-level"
                          value={value}
                          checked={accessLevel === value}
                          onChange={() => setAccessLevel(value)}
                        />
                        <span>
                          <span className="block text-sm">{label}</span>
                          <span className="block text-xs text-soft-ivory/60">{description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                </fieldset>

                {accessLevel === "VIEWER_LIMITED" && (
                  <label className="block text-sm">
                    Generations above and below you
                    <select
                      value={depth}
                      onChange={(event) => setDepth(Number(event.target.value))}
                      className="mt-2 block w-full rounded-lg border border-white/15 bg-[#180a12] px-3 py-2"
                    >
                      {Array.from({ length: 11 }, (_, value) => (
                        <option key={value} value={value}>{value} {value === 1 ? "generation" : "generations"}</option>
                      ))}
                    </select>
                    <span className="mt-2 block text-xs text-soft-ivory/60">
                      Siblings and partners at included generations are visible too.
                    </span>
                  </label>
                )}

                <fieldset>
                  <legend className="mb-3 text-sm font-semibold">Who may see your shared tree?</legend>
                  <div className="space-y-2">
                    {([
                      ["REQUESTER", "Only the person who invited you"],
                      ["SELECTED", "People I select"],
                      ["CURRENT_MEMBERS", "All current members of their tree"],
                    ] as const).map(([value, label]) => (
                      <label key={value} className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 p-3 text-sm">
                        <input
                          type="radio"
                          name="audience"
                          value={value}
                          checked={audience === value}
                          onChange={() => setAudience(value)}
                        />
                        {label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                {audience === "SELECTED" && (
                  <fieldset className="space-y-2">
                    <legend className="mb-3 text-sm font-semibold">Choose tree members</legend>
                    {details.members.map((member) => (
                      <label key={member.id} className="flex items-center gap-3 rounded-lg border border-white/10 p-3 text-sm">
                        <input
                          type="checkbox"
                          checked={recipientIds.includes(member.id)}
                          onChange={() => toggleRecipient(member.id)}
                        />
                        {member.name}
                      </label>
                    ))}
                  </fieldset>
                )}
              </div>
            ) : (
              <p className="mt-4 text-sm leading-6 text-soft-ivory/75">
                Accepting gives you access to the invited tree. It does not merge or copy tree data.
              </p>
            )}
          </>
        ) : null}

        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-red-300/20 bg-red-950/30 p-3 text-sm text-red-100">
            {error}
          </p>
        )}

        {details && (
          <div className="mt-7 flex flex-col-reverse gap-3 border-t border-white/10 pt-6 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={declineInvitation}
              disabled={submitting}
              className="rounded-lg border border-white/20 px-5 py-3 text-sm disabled:opacity-60"
            >
              Decline
            </button>
            <button
              type="button"
              onClick={acceptInvitation}
              disabled={!canAccept}
              className="rounded-lg bg-[#721b3c] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#8a244b] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? "Processing…" : isNodeLink ? "Approve and link profile" : "Accept invitation"}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
