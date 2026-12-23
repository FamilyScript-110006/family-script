import { redirect } from "next/navigation";

import InvitationBanner from "@/app/components/tree/InvitationBanner";
import OnboardingFlow from "@/app/components/onboarding/OnboardingFlow";
import { getSession } from "@/lib/auth/session";
import { getUserTreeState } from "@/lib/tree/user-tree.server";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const state = await getUserTreeState(session.user.id);
  if (state.status === "ready") redirect("/tree"); // already onboarded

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
