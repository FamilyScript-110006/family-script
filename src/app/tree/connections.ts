"use server";

import { z } from "zod";
import { prisma } from "@/config/database";
import { getSession } from "@/lib/auth/session";
import { revalidatePath } from "next/cache";

const connection = z.object({
  invitedTreeId: z.string().min(1),
  localId: z.string().min(1),
  remoteId: z.string().min(1),
  kind: z.enum(["SAME", "PARENT", "CHILD", "SIBLING", "SPOUSE", "PARTNER"]),
});

export async function connectTrees(input: unknown) {
  const session = await getSession();
  const parsed = connection.safeParse(input);
  if (!session || !parsed.success) throw new Error("Invalid connection");
  const userId = session.user.id;
  const { invitedTreeId, localId, remoteId, kind } = parsed.data;
  const active = {
    type: "FAMILY" as const,
    deletedAt: null,
    isArchived: false,
  };
  const treeId = await prisma.$transaction(async (tx) => {
    const local = await tx.treeNode.findFirst({
      where: {
        id: localId,
        deletedAt: null,
        tree: { ...active, ownerId: userId, id: { not: invitedTreeId } },
      },
      select: { treeId: true, linkedUserId: true },
    });
    const remote = await tx.treeNode.findFirst({
      where: {
        id: remoteId,
        deletedAt: null,
        tree: { ...active, id: invitedTreeId, members: { some: { userId } } },
      },
      select: { linkedUserId: true },
    });
    if (!local || !remote) throw new Error("Unavailable people");
    if (
      local.linkedUserId &&
      remote.linkedUserId &&
      (local.linkedUserId === remote.linkedUserId) !== (kind === "SAME")
    )
      return null;
    await tx.treeConnection.upsert({
      where: { userId_invitedTreeId: { userId, invitedTreeId } },
      create: { userId, ...parsed.data },
      update: { localId, remoteId, kind },
    });
    return local.treeId;
  });
  revalidatePath("/tree");
  return treeId;
}

export async function disconnectTree(invitedTreeId: string) {
  const session = await getSession();
  if (!session || typeof invitedTreeId !== "string")
    throw new Error("Invalid request");
  await prisma.treeConnection.deleteMany({
    where: { userId: session.user.id, invitedTreeId },
  });
  revalidatePath("/tree");
}
