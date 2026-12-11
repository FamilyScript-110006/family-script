import { redirect } from "next/navigation";

import AcceptTreeInvitation from "@/app/components/tree/AcceptTreeInvitation";
import { getSession } from "@/lib/auth/session";
import { invitationTokenSchema } from "@/modules/tree/tree.validator";

export const dynamic = "force-dynamic";

export default async function TreeInvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = invitationTokenSchema.parse(await params);
  const session = await getSession();

  if (!session) {
    const callbackURL = `/invitations/tree/${token}`;
    redirect(`/sign-in?callbackURL=${encodeURIComponent(callbackURL)}`);
  }

  return <AcceptTreeInvitation token={token} />;
}
