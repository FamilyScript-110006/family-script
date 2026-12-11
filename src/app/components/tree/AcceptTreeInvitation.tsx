"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function AcceptTreeInvitation({ token }: { token: string }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function acceptInvitation() {
    setSubmitting(true);
    setError("");

    try {
      const response = await fetch(
        `/api/trees/invitations/${encodeURIComponent(token)}/accept`,
        {
          method: "POST",
          credentials: "same-origin",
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

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#180a12] px-5 text-soft-ivory">
      <section className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#24101b] p-8 shadow-2xl sm:p-10">
        <p className="text-xs uppercase tracking-[0.24em] text-[#c48a9c]">FamilyScript invitation</p>
        <h1 className="mt-4 font-serif text-3xl">Join a family tree</h1>
        <p className="mt-4 text-sm leading-6 text-soft-ivory/75">
          Accepting gives you access to the invited tree. It does not merge or copy tree data.
        </p>

        {error && (
          <p role="alert" className="mt-5 rounded-lg border border-red-300/20 bg-red-950/30 p-3 text-sm text-red-100">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={acceptInvitation}
          disabled={submitting}
          className="mt-7 w-full rounded-lg bg-[#721b3c] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#8a244b] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Accepting invitation…" : "Accept invitation"}
        </button>
      </section>
    </main>
  );
}
