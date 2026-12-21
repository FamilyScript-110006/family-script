import { redirect } from "next/navigation";

import TreeView from "@/app/components/tree/TreeView";
import { getSession } from "@/lib/auth/session";
import { getUserTreeState } from "@/lib/tree/user-tree.server";

export const dynamic = "force-dynamic";

export default async function TreePage({
  searchParams,
}: {
  searchParams: Promise<{ treeId?: string | string[]; add?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { treeId, add } = await searchParams;
  const preferred = typeof treeId === "string" && treeId.length < 64 ? treeId : null;
  const addPersonOnMount = typeof add === "string" && add === "person";

  const state = await getUserTreeState(session.user.id, preferred);
  if (state.status !== "ready") redirect("/onboarding"); // first time

  return (
    <TreeView
      key={state.treeId}
      treeId={state.treeId}
      userId={session.user.id}
      addPersonOnMount={addPersonOnMount}
    />
  );
}
