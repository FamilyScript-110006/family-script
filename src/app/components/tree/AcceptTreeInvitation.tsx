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

      router.replace(`/tree?connect=1&treeId=${encodeURIComponent(treeId)}`);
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
    <main className="flex min-h-screen items-center justify-center bg-[#180a12] px-5 text-soft-ivory">
      <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#24101b] p-8 shadow-2xl sm:p-10">
        <p className="text-xs uppercase tracking-[0.24em] text-[#c48a9c]">FamilyScript invitation</p>
        <h1 className="mt-4 font-serif text-3xl">{details?.treeName ?? "Family tree invitation"}</h1>
        <p className="mt-4 text-sm leading-6 text-soft-ivory/75">
          {details && (isNodeLink ? details.invitedByName + " wants to link your profile." : details.invitedByName + " invited you to view their family tree. You can choose whether to connect it to yours after joining.")}
        </p>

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
              {submitting ? "Processing…" : isNodeLink ? "Approve and link profile" : "Accept & view tree"}
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
