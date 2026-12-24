"use client";
import { useEffect, useState } from "react";
import { useMobileTree } from "../components/tree/MobileTree";
import { useRouter } from "next/navigation";
import { FiGitMerge, FiX } from "react-icons/fi";
import { connectTrees } from "./connections";

type Tree = {
  id: string;
  name: string;
  nodes: {
    id: string;
    firstName: string;
    lastName: string | null;
    displayName: string | null;
    birthDate: Date | null;
    linkedUserId: string | null;
  }[];
};
const kinds = {
  SAME: "Same person",
  PARENT: "Parent",
  CHILD: "Child",
  SIBLING: "Sibling",
  SPOUSE: "Spouse",
  PARTNER: "Partner",
};
const field =
  "mt-2 block w-full rounded-xl border border-white/15 bg-[#25111c] px-3 py-3 text-base text-white focus:border-[#dc789d]";
function name(n: Tree["nodes"][number]) {
  return n.displayName || [n.firstName, n.lastName].filter(Boolean).join(" ");
}

export default function ConnectionPicker({
  invited,
  owned,
  userId,
}: {
  invited: Tree;
  owned: Tree[];
  userId: string;
}) {
  const router = useRouter();
  const mobile = useMobileTree();
  useEffect(() => {
    if (mobile) router.replace("/tree?treeId=" + encodeURIComponent(invited.id));
  }, [mobile, invited.id, router]);
  const [tree, setTree] = useState(owned[0]);
  const [localId, setLocal] = useState("");
  const [remoteId, setRemote] = useState("");
  const [kind, setKind] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const local = tree?.nodes.find((n) => n.id === localId);
  const remote = invited.nodes.find((n) => n.id === remoteId);
  const open = (id: string) =>
    router.replace("/tree?treeId=" + encodeURIComponent(id));
  const available = tree && invited.nodes.length > 0;
  if (mobile !== false) return null;
  function options(t: Tree) {
    return (
      <>
        <option value="">Choose a person</option>
        {t.nodes.map((n) => (
          <option key={n.id} value={n.id}>
            {name(n)}
            {n.birthDate ? " · " + n.birthDate.getUTCFullYear() : ""}
            {n.linkedUserId === userId ? " (You)" : ""}
          </option>
        ))}
      </>
    );
  }
  return (
    <main className="fixed inset-0 z-[2000] grid place-items-center overflow-y-auto bg-[#10060e]/95 p-4 text-soft-ivory">
      <form
        aria-labelledby="connect-title"
        className="relative w-full max-w-[740px] rounded-3xl border border-white/20 bg-[#1c0b15] p-6 shadow-2xl sm:p-9"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !available) return;
          setBusy(true);
          setError("");
          try {
            const id = await connectTrees({
              localId,
              remoteId,
              kind,
              invitedTreeId: invited.id,
            });
            if (id) {
              open(id);
              return;
            }
            setError(
              "These people’s linked accounts conflict with the selected relationship. Check both profiles.",
            );
          } catch {
            setError(
              "Couldn’t connect these trees. Refresh and check your access to both people.",
            );
          }
          setBusy(false);
        }}
      >
        <button
          type="button"
          disabled={busy}
          aria-label="Open separately"
          className="absolute right-5 top-5 rounded-full bg-black/25 p-3"
          onClick={() => open(invited.id)}
        >
          <FiX />
        </button>
        <p className="flex items-center gap-2 pr-12 text-xs uppercase tracking-[.18em] text-[#e9afc3]">
          <FiGitMerge /> Invitation accepted
        </p>
        <h1 id="connect-title" className="mt-5 text-3xl">
          {available
            ? "Where do the trees connect?"
            : "Welcome to " + invited.name}
        </h1>
        {available ? (
          <>
            <p className="mt-2 text-sm text-white/70">
              Only you see the merged view. Both trees keep their members and
              permissions.
            </p>
            <label className="mt-6 block text-sm">
              Your family tree
              <select
                className={field}
                value={tree.id}
                onChange={(e) => {
                  setTree(owned.find((t) => t.id === e.target.value)!);
                  setLocal("");
                }}
              >
                {owned.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="my-5 grid gap-4 text-sm sm:grid-cols-2">
              <label className="min-w-0">
                Person in your tree
                <select
                  required
                  className={field}
                  value={localId}
                  onChange={(e) => setLocal(e.target.value)}
                >
                  {options(tree)}
                </select>
              </label>
              <label className="min-w-0">
                Person in {invited.name}
                <select
                  required
                  className={field}
                  value={remoteId}
                  onChange={(e) => setRemote(e.target.value)}
                >
                  {options(invited)}
                </select>
              </label>
            </div>
            <fieldset>
              <legend className="text-sm">
                Who is {remote ? name(remote) : "the invited tree’s person"} to{" "}
                {local ? name(local) : "the person in your tree"}?
              </legend>
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                {Object.entries(kinds).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={kind === key}
                    onClick={() => {
                      setKind(key);
                      setError("");
                    }}
                    className="rounded-xl border border-white/15 py-4 text-sm aria-pressed:border-[#ba537a] aria-pressed:bg-[#4b1930]"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
            <p
              aria-live="polite"
              className="mt-4 min-h-6 text-sm text-[#efbbce]"
            >
              {local && remote && kind
                ? kind === "SAME"
                  ? name(remote) + " will appear once as " + name(local) + "."
                  : name(remote) +
                    " is the " +
                    kind.toLowerCase() +
                    " of " +
                    name(local) +
                    "."
                : "Choose Same person if both profiles represent one relative."}
            </p>
          </>
        ) : (
          <p className="mt-4 text-white/75">
            You need a person in each tree to connect them. You can open the
            invited tree separately now.
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="mt-6 flex items-center justify-between gap-4 border-t border-white/10 pt-5">
          <button
            type="button"
            disabled={busy}
            className="underline underline-offset-4"
            onClick={() => open(invited.id)}
          >
            Open separately
          </button>
          {available && (
            <button
              disabled={!local || !remote || !kind || busy}
              className="rounded-full bg-[#78153d] px-6 py-3 disabled:opacity-40"
            >
              {busy ? "Connecting…" : "Merge trees"}
            </button>
          )}
        </div>
      </form>
    </main>
  );
}
