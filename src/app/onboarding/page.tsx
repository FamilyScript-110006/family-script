import { redirect } from "next/navigation";
import { ownTreePath, withReturnPath } from "@/lib/auth/return-path";

import InvitationBanner from "@/app/components/tree/InvitationBanner";
import OnboardingFlow from "@/app/components/onboarding/OnboardingFlow";
import { getSession } from "@/lib/auth/session";
import { getUserTreeState } from "@/lib/tree/user-tree.server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({searchParams}: {searchParams:Promise<{own?:string}>}) {
  const own = (await searchParams).own === "1";
  const session = await getSession();
  if (!session) redirect(withReturnPath("/sign-in", own ? ownTreePath : undefined));

  const state = await getUserTreeState(session.user.id, null, own);
  if (state.status === "ready") redirect(own ? "/tree?treeId="+encodeURIComponent(state.treeId) : "/tree");

  return (
    <>
      <InvitationBanner onboarding />
      <OnboardingFlow
        defaultName={session.user.name ?? ""}
        existingTreeId={state.status === "incomplete" ? state.treeId : null}
        existingMeNodeId={state.status === "incomplete" ? state.meNodeId : null}
      />
    </>
  );
}
