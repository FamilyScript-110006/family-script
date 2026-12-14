import { redirect } from "next/navigation";

import TimelineView from "@/app/components/timeline/TimelineView";
import { getSession } from "@/lib/auth/session";
import { getUserTreeState } from "@/lib/tree/user-tree.server";

export const dynamic = "force-dynamic";

export default async function TimelinePage({
  searchParams,
}: {
  searchParams: Promise<{ treeId?: string | string[] }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { treeId } = await searchParams;
  const preferred = typeof treeId === "string" && treeId.length < 64 ? treeId : null;

  const state = await getUserTreeState(session.user.id, preferred);
  if (state.status !== "ready") redirect("/onboarding");

  return <TimelineView treeId={state.treeId} userId={session.user.id} />;
}
