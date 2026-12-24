import { notFound, redirect } from "next/navigation";

import AcceptTreeInvitation from "@/app/components/tree/AcceptTreeInvitation";
import { getSession } from "@/lib/auth/session";
import { invitationTokenSchema } from "@/modules/tree/tree.validator";

import { prisma } from "@/config/database";
import GuestTree from "./GuestTree";

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};

export const dynamic = "force-dynamic";

export default async function TreeInvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const parsed = invitationTokenSchema.safeParse(await params);
  if (!parsed.success) notFound();
  const { token } = parsed.data;
  const session = await getSession();

  if (!session) {
    const callbackURL = `/invitations/tree/${token}`;
    const signIn = "/sign-in?callbackURL=" + encodeURIComponent(callbackURL);
    const invitation = await prisma.invitation.findFirst({
      where: {
        token, status: "PENDING", revokedAt: null, expiresAt: { gt: new Date() },
        tree: { deletedAt: null, isArchived: false },
      },
      select: { kind: true, treeId: true, invitedById: true },
    });
    if (!invitation) notFound();
    if (invitation.kind !== "TREE_MEMBER") redirect(signIn);
    return <GuestTree {...invitation} signIn={signIn} />;
  }

  return <AcceptTreeInvitation token={token} />;
}
