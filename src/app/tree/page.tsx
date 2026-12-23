import { redirect } from "next/navigation";
import { prisma } from "@/config/database";
import ConnectionPicker from "./ConnectionPicker";

import TreeView from "@/app/components/tree/TreeView";
import { getSession } from "@/lib/auth/session";
import { getUserTreeState } from "@/lib/tree/user-tree.server";

export const dynamic = "force-dynamic";

export default async function TreePage({
  searchParams,
}: {
  searchParams: Promise<{
    treeId?: string | string[];
    add?: string | string[];
    connect?: string;
  }>;
}) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const { treeId, add, connect } = await searchParams;
  const preferred =
    typeof treeId === "string" && treeId.length < 64 ? treeId : null;
  const addPersonOnMount = typeof add === "string" && add === "person";

  const state = await getUserTreeState(session.user.id, preferred);
  if (state.status !== "ready") redirect("/onboarding"); // first time

  const userId = session.user.id;
  const treeOwner = await prisma.tree.findUnique({
    where: { id: state.treeId },
    select: { ownerId: true },
  });
  const isTreeOwner = treeOwner?.ownerId === userId;
  const links = await prisma.treeConnection.findMany({
    where: {
      userId,
      local: {
        treeId: state.treeId,
        deletedAt: null,
        tree: { ownerId: userId },
      },
      remote: {
        deletedAt: null,
        tree: {
          deletedAt: null,
          isArchived: false,
          members: { some: { userId } },
        },
      },
    },
    select: {
      localId: true,
      remoteId: true,
      kind: true,
      invitedTreeId: true,
      remote: { select: { tree: { select: { name: true } } } },
    },
  });
  if (connect === "1" && preferred === state.treeId) {
    const trees = await prisma.tree.findMany({
      where: {
        deletedAt: null,
        isArchived: false,
        type: "FAMILY",
        OR: [
          { ownerId: userId, id: { not: preferred } },
          { id: preferred, members: { some: { userId } } },
        ],
      },
      select: {
        id: true,
        name: true,
        nodes: {
          where: { deletedAt: null },
          orderBy: { firstName: "asc" },
          select: {
            id: true,
            firstName: true,
            lastName: true,
            displayName: true,
            birthDate: true,
            linkedUserId: true,
          },
        },
      },
    });
    const invited = trees.find((t) => t.id === preferred);
    if (invited)
      return (
        <ConnectionPicker
          invited={invited}
          owned={trees.filter((t) => t.id !== preferred && t.nodes.length)}
          userId={userId}
        />
      );
  }
  const joined = await prisma.tree.findMany({
    where: {
      members: { some: { userId } },
      ownerId: { not: userId },
      deletedAt: null,
      isArchived: false,
      type: "FAMILY",
    },
    select: { id: true, name: true },
  });
  return (
    <TreeView
      key={JSON.stringify([state.treeId, links, addPersonOnMount])}
      joined={joined}
      links={links.map(({ remote, ...link }) => ({
        ...link,
        name: remote.tree.name,
      }))}
      treeId={state.treeId}
      userId={session.user.id}
      isTreeOwner={isTreeOwner}
      addPersonOnMount={addPersonOnMount}
    />
  );
}
