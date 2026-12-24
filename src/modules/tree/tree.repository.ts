
import { Prisma, Tree, TreeNode, Relationship, FamilyProfile, OrganizationProfile, TribeProfile, Invitation, TreeMember } from "@prisma/client";

import { PrismaClient } from "@prisma/client";
import crypto from "crypto";
import { TreeMemberRole, InvitationStatus, InvitationKind, SharedTreeAccessLevel, SharedTreeAudience, SharedNodeMatchDecision, TreeType } from "@prisma/client";

import { planSiblingParents, wouldCreateParentCycle } from "@/lib/tree/relationship-rules";
import { storeProfileSuggestionValue } from "./profile-suggestions";
import { NodeAlreadyLinkedError, NodeNotInTreeError, RelationshipCycleError, RelationshipAlreadyExistsError, InvalidTreeOperationError, TreeNodeNotFoundError } from "./tree.errors";
import type { CreateRelationshipInput } from "./tree.types";

export class TreeRepository {
  async changeConnection(
    existing: Relationship,
    data: Pick<Relationship, "sourceNodeId" | "targetNodeId" | "type" | "label" | "parentKind"> &
      Partial<Pick<Relationship, "status" | "startDate" | "endDate" | "notes">>,
  ) {
    return this.db.$transaction(async tx => {
      const { treeId, id } = existing;
      const { sourceNodeId, targetNodeId, type } = data;
      const others = { treeId, id: { not: id } };
      const duplicate = await tx.relationship.findFirst({
        where: { ...others, type, OR: [
          { sourceNodeId, targetNodeId },
          { sourceNodeId: targetNodeId, targetNodeId: sourceNodeId },
        ] },
        select: { id: true },
      });
      if (duplicate) throw new RelationshipAlreadyExistsError();
      if (type === "PARENT" || type === "SIBLING") {
        // Exclude the old direction so a parent/child reversal can be validated.
        const parents = await tx.relationship.findMany({
          where: { ...others, type: "PARENT" },
          select: { sourceNodeId: true, targetNodeId: true, type: true, label: true },
        });
        if (type === "PARENT" && wouldCreateParentCycle(parents, sourceNodeId, targetNodeId)) {
          throw new RelationshipCycleError();
        }
        if (type === "SIBLING") {
          try {
            planSiblingParents(parents, sourceNodeId, targetNodeId, [], data.label ?? undefined);
          } catch (error) {
            throw new InvalidTreeOperationError(error instanceof Error ? error.message : "Invalid sibling relationship.");
          }
        }
      }
      return tx.relationship.update({ where: { id, treeId, updatedAt: existing.updatedAt }, data });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
  async createFamilyLink(treeId: string, createdById: string, input: CreateRelationshipInput) {
    const { siblingParents = [], ...link } = input;
    return this.db.$transaction(async tx => {
      const ids = new Set([link.sourceNodeId, link.targetNodeId, ...siblingParents.map(p => p.id)]);
      const count = await tx.treeNode.count({where:{treeId, deletedAt:null, id:{in:[...ids]}}});
      if (count !== ids.size) throw new NodeNotInTreeError();
      const parents = await tx.relationship.findMany({
        where:{treeId,type:"PARENT"},
        select:{sourceNodeId:true,targetNodeId:true,type:true,label:true},
      });
      if (link.type === "SIBLING") {
        const additions = planSiblingParents(parents,link.sourceNodeId,link.targetNodeId,siblingParents,link.label);
        if (additions.length) {
          await tx.relationship.createMany({data:additions.map(edge=>({
            ...edge,treeId,createdById,type:"PARENT" as const,
          }))});
        }
      } else if (wouldCreateParentCycle(parents,link.sourceNodeId,link.targetNodeId)) {
        throw new RelationshipCycleError();
      }
      return tx.relationship.create({data:{...link,treeId,createdById}});
    }, {isolationLevel: Prisma.TransactionIsolationLevel.Serializable});
  }

    constructor(private readonly db: PrismaClient) {}
  /**
   * Create a new tree
   */
  async create(data: Prisma.TreeCreateInput): Promise<Tree> {
    return this.db.tree.create({
      data,
    });
  }

  async findNodesByTrees(treeIds: string[]): Promise<TreeNode[]> {
    if (treeIds.length === 0) return [];
    return this.db.treeNode.findMany({
      where: { treeId: { in: treeIds }, deletedAt: null },
      orderBy: { createdAt: "asc" },
    });
  }

  /**
   * Find tree by ID
   */
  async findById(id: string): Promise<Tree | null> {
    return this.db.tree.findUnique({
      where: { id },
    });
  }

  async findRelationshipsByTrees(treeIds: string[]): Promise<Relationship[]> {
    if (treeIds.length === 0) return [];
    return this.db.relationship.findMany({
      where: { treeId: { in: treeIds } },
      orderBy: { createdAt: "desc" },
    });
  }

  async findUserById(id: string) {
    return this.db.user.findUnique({
      where: { id },
      select: { id: true, email: true, name: true, username: true },
    });
  }

  async findUserByEmail(email: string) {
    return this.db.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { id: true, email: true },
    });
  }

  async findLayoutOffsets(treeId: string, userId: string) {
    const preference = await this.db.treeLayoutPreference.findUnique({
      where: { treeId_userId: { treeId, userId } },
      select: { offsets: true },
    });

    return preference?.offsets ?? null;
  }

  async upsertLayoutOffsets(
    treeId: string,
    userId: string,
    offsets: Prisma.InputJsonValue,
  ) {
    return this.db.treeLayoutPreference.upsert({
      where: { treeId_userId: { treeId, userId } },
      create: { treeId, userId, offsets },
      update: { offsets },
      select: { offsets: true },
    });
  }

  /**
   * Find tree by slug
   */
  async findBySlug(slug: string): Promise<Tree | null> {
    return this.db.tree.findUnique({
      where: { slug },
    });
  }

  /**
   * Find all trees owned by a user
   */
  async findByOwner(ownerId: string): Promise<Tree[]> {
    return this.db.tree.findMany({
      where: {
        ownerId,
        deletedAt: null,
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }

  /**
   * Trees the user belongs to as a member (owner rows included).
   */
  async findByMember(userId: string): Promise<Tree[]> {
    const memberships = await this.db.treeMember.findMany({
      where: { userId, tree: { deletedAt: null, isArchived: false } },
      include: { tree: true },
      orderBy: { joinedAt: "desc" },
    });

    return memberships.map((m) => m.tree);
  }

  async findOwnedFamilyTree(userId: string): Promise<Tree | null> {
    return this.db.tree.findFirst({
      where: {
        ownerId: userId,
        type: "FAMILY",
        deletedAt: null,
        isArchived: false,
      },
      orderBy: { createdAt: "desc" },
    });
  }

  async findInvitationAudience(treeId: string) {
    const tree = await this.db.tree.findFirst({
      where: { id: treeId, deletedAt: null, isArchived: false },
      select: {
        ownerId: true,
        members: {
          select: {
            user: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    return tree
      ? {
          ownerId: tree.ownerId,
          members: tree.members.map(({ user }) => user),
        }
      : null;
  }

  /**
   * A live tree the user owns, belongs to, or can fully access via a share.
   */
  async findAccessibleById(treeId: string, userId: string): Promise<Tree | null> {
    return this.db.tree.findFirst({
      where: {
        id: treeId,
        deletedAt: null,
        isArchived: false,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
          {
            sharedInvitations: {
              some: {
                kind: InvitationKind.NODE_LINK,
                status: InvitationStatus.ACCEPTED,
                revokedAt: null,
                sharedAccessLevel: { in: ["VIEWER_FULL", "EDITOR"] },
                sharedRecipients: { some: { userId } },
              },
            },
          },
          {
            invitations: {
              some: {
                kind: InvitationKind.NODE_LINK,
                status: InvitationStatus.ACCEPTED,
                hostAccessRevokedAt: null,
                invitedUserId: userId,
                role: { in: [TreeMemberRole.VIEWER, TreeMemberRole.EDITOR] },
              },
            },
          },
        ],
      },
    });
  }

  async findAccessibleTrees(userId: string): Promise<Tree[]> {
    return this.db.tree.findMany({
      where: {
        type: TreeType.FAMILY,
        deletedAt: null,
        isArchived: false,
        OR: [
          { ownerId: userId },
          { members: { some: { userId } } },
          {
            sharedInvitations: {
              some: {
                kind: InvitationKind.NODE_LINK,
                status: InvitationStatus.ACCEPTED,
                revokedAt: null,
                sharedAccessLevel: { in: ["VIEWER_FULL", "EDITOR"] },
                sharedRecipients: { some: { userId } },
              },
            },
          },
          {
            invitations: {
              some: {
                kind: InvitationKind.NODE_LINK,
                status: InvitationStatus.ACCEPTED,
                hostAccessRevokedAt: null,
                invitedUserId: userId,
                role: { in: [TreeMemberRole.VIEWER, TreeMemberRole.EDITOR] },
              },
            },
          },
        ],
      },
      orderBy: { name: "asc" },
    });
  }

  async findSharedAccessLevels(treeId: string, userId: string): Promise<SharedTreeAccessLevel[]> {
    const invitations = await this.db.invitation.findMany({
      where: {
        sourceTreeId: treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
        sharedRecipients: { some: { userId } },
        sharedAccessLevel: { in: ["VIEWER_FULL", "EDITOR"] },
      },
      select: { sharedAccessLevel: true },
    });
    return invitations.flatMap((invitation) =>
      invitation.sharedAccessLevel ? [invitation.sharedAccessLevel] : [],
    );
  }

  async findNodeLinkHostAccessRoles(
    treeId: string,
    userId: string,
  ): Promise<TreeMemberRole[]> {
    const invitations = await this.db.invitation.findMany({
      where: {
        treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        hostAccessRevokedAt: null,
        invitedUserId: userId,
        role: { in: [TreeMemberRole.VIEWER, TreeMemberRole.EDITOR] },
      },
      select: { role: true },
    });
    return invitations.map(({ role }) => role);
  }

  /**
   * Update tree
   */
  async update(
    id: string,
    data: Prisma.TreeUpdateInput
  ): Promise<Tree> {
    return this.db.tree.update({
      where: { id },
      data,
    });
  }

  /**
   * Soft delete tree
   */
  async softDelete(id: string): Promise<Tree> {
    return this.db.tree.update({
      where: { id },
      data: {
        deletedAt: new Date(),
      },
    });
  }

  /**
   * Restore tree
   */
  async restore(id: string): Promise<Tree> {
    return this.db.tree.update({
      where: { id },
      data: {
        deletedAt: null,
      },
    });
  }

  /**
   * Check if slug exists
   */
  async slugExists(slug: string): Promise<boolean> {
    const tree = await this.db.tree.findUnique({
      where: { slug },
      select: { id: true },
    });

    return !!tree;
  }

  /**
   * Check if tree exists
   */
  async exists(id: string): Promise<boolean> {
    const tree = await this.db.tree.findUnique({
      where: { id },
      select: { id: true },
    });

    return !!tree;
  }

  /**
   * Create a node (person) inside a tree
   */
  async createNode(
    treeId: string,
    data: Prisma.TreeNodeCreateWithoutTreeInput
  ): Promise<TreeNode> {
    return this.db.treeNode.create({
      data: {
        ...data,
        tree: {
          connect: { id: treeId },
        },
      },
    });
  }
 
  /**
   * Find a node by ID, scoped to a tree
   */
  async findNodeById(treeId: string, nodeId: string): Promise<TreeNode | null> {
    return this.db.treeNode.findFirst({
      where: {
        id: nodeId,
        treeId,
        deletedAt: null,
      },
    });
  }
 
  /**
   * The node in this tree that is linked to a given user, if any.
   */
  async findNodeByLinkedUser(treeId: string, userId: string): Promise<TreeNode | null> {
    return this.db.treeNode.findFirst({
      where: { treeId, linkedUserId: userId, deletedAt: null },
    });
  }

  /**
   * Find all nodes belonging to a tree
   */
  async findNodesByTree(treeId: string): Promise<TreeNode[]> {
    return this.db.treeNode.findMany({
      where: {
        treeId,
        deletedAt: null,
      },
      orderBy: {
        createdAt: "asc",
      },
    });
  }

  async findNodesForRelationshipGraph(
    treeId: string,
  ): Promise<Pick<TreeNode, "id" | "gender" | "deletedAt" | "linkedUserId">[]> {
    return this.db.treeNode.findMany({
      where: { treeId },
      select: {
        id: true,
        gender: true,
        deletedAt: true,
        linkedUserId: true,
      },
    });
  }
 
  /**
   * Update a node
   */
  async updateNode(
    nodeId: string,
    data: Prisma.TreeNodeUpdateInput
  ): Promise<TreeNode> {
    return this.db.treeNode.update({
      where: { id: nodeId },
      data,
    });
  }

  async updateNodeWithHistory(
    treeId: string,
    nodeId: string,
    userId: string,
    data: Prisma.TreeNodeUpdateInput,
  ): Promise<TreeNode> {
    return this.db.$transaction(async (tx) => {
      const current = await tx.treeNode.findFirst({ where: { id: nodeId, treeId } });
      if (!current) throw new TreeNodeNotFoundError();

      for (const field of Object.keys(data)) {
        const nextValue = data[field as keyof Prisma.TreeNodeUpdateInput];
        if (nextValue === undefined) continue;
        const previousValue = current[field as keyof TreeNode];
        if (JSON.stringify(previousValue) === JSON.stringify(nextValue)) continue;

        await tx.profileSuggestion.create({
          data: {
            treeId,
            nodeId,
            field,
            value: storeProfileSuggestionValue(nextValue),
            previousValue: storeProfileSuggestionValue(previousValue),
            source: "DIRECT_EDIT",
            status: "APPROVED",
            createdById: userId,
            reviewedById: userId,
            reviewedAt: new Date(),
          },
        });
      }

      return tx.treeNode.update({ where: { id: nodeId }, data });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
 
  /**
   * Soft delete a node
   */
  async softDeleteNode(nodeId: string): Promise<TreeNode> {
    return this.db.treeNode.update({
      where: { id: nodeId },
      data: {
        deletedAt: new Date(),
      },
    });
  }
 
    /**
   * Create a relationship between two nodes in a tree
   */
  async createRelationship(
    treeId: string,
    createdById: string,
    data: Omit<Prisma.RelationshipCreateInput, "tree" | "createdBy" | "sourceNode" | "targetNode"> & {
      sourceNodeId: string;
      targetNodeId: string;
    }
  ): Promise<Relationship> {
    const { sourceNodeId, targetNodeId, ...rest } = data;
 
    return this.db.relationship.create({
      data: {
        ...rest,
        tree: { connect: { id: treeId } },
        sourceNode: { connect: { id: sourceNodeId } },
        targetNode: { connect: { id: targetNodeId } },
        createdBy: { connect: { id: createdById } },
      },
    });
  }
 
  /**
   * Find a relationship by ID, scoped to a tree
   */
  async findRelationshipById(
    treeId: string,
    relationshipId: string
  ): Promise<Relationship | null> {
    return this.db.relationship.findFirst({
      where: {
        id: relationshipId,
        treeId,
      },
    });
  }
 
  /**
   * Find all relationships in a tree, optionally filtered to
   * ones involving a specific node (as source or target)
   */
  async findRelationshipsByTree(
    treeId: string,
    nodeId?: string
  ): Promise<Relationship[]> {
    return this.db.relationship.findMany({
      where: {
        treeId,
        ...(nodeId
          ? {
              OR: [{ sourceNodeId: nodeId }, { targetNodeId: nodeId }],
            }
          : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
    });
  }
 
  /**
   * Check whether a relationship of this exact type already exists
   * between the two nodes (in either direction)
   */
  async relationshipExists(
    sourceNodeId: string,
    targetNodeId: string,
    type: Prisma.RelationshipCreateInput["type"]
  ): Promise<boolean> {
    const relationship = await this.db.relationship.findFirst({
      where: {
        type,
        OR: [
          { sourceNodeId, targetNodeId },
          { sourceNodeId: targetNodeId, targetNodeId: sourceNodeId },
        ],
      },
      select: { id: true },
    });
 
    return !!relationship;
  }
 
  /**
   * Update a relationship
   */
  async updateRelationship(
    relationshipId: string,
    data: Prisma.RelationshipUpdateInput
  ): Promise<Relationship> {
    return this.db.relationship.update({
      where: { id: relationshipId },
      data,
    });
  }
 
  /**
   * Delete a relationship (hard delete — relationships don't carry
   * their own soft-delete field in the schema)
   */
  async deleteRelationship(relationshipId: string): Promise<Relationship> {
    return this.db.relationship.delete({
      where: { id: relationshipId },
    });
  }

  /**
   * Fetch a node's family profile (if it has one yet)
   */
  async findFamilyProfileByNodeId(nodeId: string): Promise<FamilyProfile | null> {
    return this.db.familyProfile.findUnique({
      where: { nodeId },
    });
  }
 
  /**
   * Create or update a node's family profile in one call.
   * Most nodes won't have a profile row until the first update,
   * so this upserts rather than requiring a separate "create" step.
   */
  async upsertFamilyProfile(
  nodeId: string,
  data: Omit<Prisma.FamilyProfileUncheckedCreateInput, "nodeId">
  ): Promise<FamilyProfile> {
    return this.db.familyProfile.upsert({
      where: { nodeId },
      create: {
        ...data,
        nodeId,
      },
      update: data,
    });
  }

  async upsertFamilyProfileWithHistory(
    treeId: string,
    nodeId: string,
    userId: string,
    data: Omit<Prisma.FamilyProfileUncheckedCreateInput, "nodeId">,
  ): Promise<FamilyProfile> {
    return this.db.$transaction(async (tx) => {
      const current = await tx.familyProfile.findUnique({ where: { nodeId } });
      for (const field of Object.keys(data)) {
        const nextValue = data[field as keyof typeof data];
        if (nextValue === undefined) continue;
        const previousValue = current?.[field as keyof FamilyProfile] ?? null;
        if (JSON.stringify(previousValue) === JSON.stringify(nextValue)) continue;

        await tx.profileSuggestion.create({
          data: {
            treeId,
            nodeId,
            field: `familyProfile.${field}`,
            value: storeProfileSuggestionValue(nextValue),
            previousValue: storeProfileSuggestionValue(previousValue),
            source: "DIRECT_EDIT",
            status: "APPROVED",
            createdById: userId,
            reviewedById: userId,
            reviewedAt: new Date(),
          },
        });
      }

      return tx.familyProfile.upsert({
        where: { nodeId },
        create: { ...data, nodeId },
        update: data,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }

  // ===== ORGANIZATION PROFILE =====
 
  async findOrganizationProfileByNodeId(nodeId: string): Promise<OrganizationProfile | null> {
    return this.db.organizationProfile.findUnique({
      where: { nodeId },
    });
  }
 
  async upsertOrganizationProfile(
  nodeId: string,
  data: Omit<Prisma.OrganizationProfileUncheckedCreateInput, "nodeId">
): Promise<OrganizationProfile> {
    return this.db.organizationProfile.upsert({
      where: { nodeId },
      create: {
        ...data,
        nodeId,
      },
      update: data,
    });
  }
 
  // ===== TRIBE PROFILE =====
 
  async findTribeProfileByNodeId(nodeId: string): Promise<TribeProfile | null> {
    return this.db.tribeProfile.findUnique({
      where: { nodeId },
    });
  }
 
  async upsertTribeProfile(
  nodeId: string,
  data: Omit<Prisma.TribeProfileUncheckedCreateInput, "nodeId">
): Promise<TribeProfile> {
    return this.db.tribeProfile.upsert({
      where: { nodeId },
      create: {
        ...data,
        nodeId,
      },
      update: data,
    });
  }

  // ===== INVITATIONS =====
 
  async createInvitation(
    treeId: string,
    invitedById: string,
    data: {
      email: string;
      invitedUserId: string | null;
      role: Prisma.InvitationCreateInput["role"];
      token: string;
      expiresAt: Date;
      kind?: InvitationKind;
      connectedNodeId?: string;
      connectionRelation?: string;
      connectionSubOption?: string | null;
      sourceTreeId?: string;
      sourceNodeId?: string;
    }
  ): Promise<Invitation> {
    return this.db.invitation.create({
      data: {
        ...data,
        treeId,
        invitedById,
      },
    });
  }
 
  async findPendingInvitation(
    treeId: string,
    email: string,
    invitedUserId: string | null,
    now: Date,
  ) {
    return this.db.invitation.findFirst({
      where: {
        treeId,
        kind: InvitationKind.TREE_MEMBER,
        status: InvitationStatus.PENDING,
        expiresAt: { gt: now },
        OR: [
          { email: { equals: email, mode: "insensitive" } },
          ...(invitedUserId ? [{ invitedUserId }] : []),
        ],
      },
      select: { id: true },
    });
  }

  async findInvitationByToken(token: string): Promise<Invitation | null> {
    return this.db.invitation.findUnique({
      where: { token },
    });
  }

  async findInvitationDetailsByToken(token: string) {
    return this.db.invitation.findUnique({
      where: { token },
      include: {
        tree: { select: { id: true, name: true } },
        invitedBy: { select: { id: true, name: true } },
        connectedNode: { select: { id: true, displayName: true, firstName: true, lastName: true } },
        sharedRecipients: {
          include: { user: { select: { id: true, name: true, email: true } } },
        },
      },
    });
  }

  async findPendingNodeLinkInvitation(treeId: string, invitedUserId: string) {
    return this.db.invitation.findFirst({
      where: {
        treeId,
        invitedUserId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.PENDING,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
  }

  async findPendingInvitationsForUser(userId: string, email: string, now: Date) {
    return this.db.invitation.findMany({
      where: {
        status: InvitationStatus.PENDING,
        expiresAt: { gt: now },
        OR: [
          { invitedUserId: userId },
          {
            invitedUserId: null,
            email: { equals: email, mode: "insensitive" },
          },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      select: {
        id: true,
        token: true,
        kind: true,
        connectionRelation: true,
        connectionSubOption: true,
        createdAt: true,
        expiresAt: true,
        tree: { select: { name: true } },
        invitedBy: { select: { name: true } },
        connectedNode: {
          select: { displayName: true, firstName: true, lastName: true },
        },
      },
    });
  }

  async findNodeLinkInvitationForRecipient(invitationId: string, userId: string) {
    return this.db.invitation.findFirst({
      where: {
        id: invitationId,
        kind: InvitationKind.NODE_LINK,
        invitedUserId: userId,
      },
      select: { id: true, sourceTreeId: true, linkedNodeId: true },
    });
  }

  async findNodeLinkInvitationForRevoke(invitationId: string, sourceTreeId: string) {
    return this.db.invitation.findFirst({
      where: {
        id: invitationId,
        sourceTreeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
      },
      select: { id: true },
    });
  }

  async findNodeLinkHostShares(treeId: string) {
    return this.db.invitation.findMany({
      where: {
        treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        hostAccessRevokedAt: null,
        invitedUserId: { not: null },
        role: { in: [TreeMemberRole.VIEWER, TreeMemberRole.EDITOR] },
      },
      orderBy: { acceptedAt: "desc" },
      include: {
        invitedUser: { select: { id: true, name: true } },
        linkedNode: { select: { displayName: true, firstName: true, lastName: true } },
      },
    });
  }

  async listPendingNodeLinkInvitations(treeId: string, invitedById: string, now: Date) {
    return this.db.invitation.findMany({
      where: {
        treeId,
        invitedById,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.PENDING,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        connectionRelation: true,
        invitedUser: { select: { name: true } },
        connectedNode: { select: { displayName: true, firstName: true, lastName: true } },
        expiresAt: true,
      },
    });
  }

  async findNodeLinkInvitationForHostRevoke(invitationId: string, treeId: string) {
    return this.db.invitation.findFirst({
      where: {
        id: invitationId,
        treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        hostAccessRevokedAt: null,
      },
      select: { id: true },
    });
  }

  async findSharedNodeLink(treeId: string, userId: string) {
    return this.db.invitation.findFirst({
      where: {
        treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
        sharedRecipients: { some: { userId } },
      },
      include: {
        sourceTree: { select: { id: true, name: true, ownerId: true, type: true } },
        sourceNode: true,
        linkedNode: true,
        sharedRecipients: { select: { userId: true } },
      },
    });
  }

  async findNodeLinkInvitationsByHostTree(treeId: string, userId: string) {
    return this.db.invitation.findMany({
      where: {
        treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
        sharedRecipients: { some: { userId } },
      },
      include: {
        sourceTree: { select: { id: true, name: true, ownerId: true, type: true } },
        sourceNode: true,
        linkedNode: true,
      },
    });
  }

  async findSharedNodeMatchDecisions(invitationIds: string[]) {
    if (invitationIds.length === 0) return [];
    return this.db.sharedNodeMatch.findMany({
      where: { invitationId: { in: invitationIds } },
      select: {
        invitationId: true,
        sourceNodeId: true,
        targetNodeId: true,
        decision: true,
      },
    });
  }

  async findNodeLinkInvitationForMatch(
    treeId: string,
    userId: string,
    invitationId: string,
  ) {
    return this.db.invitation.findFirst({
      where: {
        id: invitationId,
        treeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
        sharedRecipients: { some: { userId } },
      },
      select: { id: true, sourceTreeId: true, sourceNodeId: true },
    });
  }

  async upsertSharedNodeMatch(input: {
    invitationId: string;
    sourceNodeId: string;
    targetNodeId: string | null;
    decision: SharedNodeMatchDecision;
    reviewedById: string;
  }) {
    return this.db.sharedNodeMatch.upsert({
      where: {
        invitationId_sourceNodeId: {
          invitationId: input.invitationId,
          sourceNodeId: input.sourceNodeId,
        },
      },
      create: input,
      update: {
        targetNodeId: input.targetNodeId,
        decision: input.decision,
        reviewedById: input.reviewedById,
      },
    });
  }

  async findNodeLinkInvitationsBySourceTree(sourceTreeId: string) {
    return this.db.invitation.findMany({
      where: {
        sourceTreeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
      },
      select: { id: true, treeId: true, invitedUserId: true, linkedNodeId: true },
    });
  }

  async listNodeLinkSharesForSourceTree(sourceTreeId: string) {
    return this.db.invitation.findMany({
      where: {
        sourceTreeId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
      },
      orderBy: { acceptedAt: "desc" },
      include: {
        tree: { select: { id: true, name: true } },
        linkedNode: { select: { displayName: true, firstName: true, lastName: true } },
        sharedRecipients: {
          include: { user: { select: { id: true, name: true } } },
        },
      },
    });
  }
 
  async findInvitationById(treeId: string, invitationId: string): Promise<Invitation | null> {
    return this.db.invitation.findFirst({
      where: { id: invitationId, treeId },
    });
  }

  async acceptInvitationTransaction(input: {
    invitationId: string;
    treeId: string;
    userId: string;
    email: string;
    role: TreeMemberRole;
    now: Date;
  }): Promise<TreeMember | null> {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: {
          id: input.invitationId,
          treeId: input.treeId,
          // A pending invitation's role may change between lookup and acceptance.
          role: input.role,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: input.now },
          OR: [
            { invitedUserId: input.userId },
            {
              invitedUserId: null,
              email: { equals: input.email, mode: "insensitive" },
            },
          ],
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: input.now,
          invitedUserId: input.userId,
        },
      });

      if (claimed.count !== 1) return null;

      return tx.treeMember.create({
        data: {
          treeId: input.treeId,
          userId: input.userId,
          role: input.role,
        },
      });
    });
  }

  async acceptNodeLinkInvitationTransaction(input: {
    invitationId: string;
    hostTreeId: string;
    connectedNodeId: string;
    sourceTreeId: string;
    sourceNodeId: string;
    inviterId: string;
    userId: string;
    email: string;
    profileName: string;
    relationship: {
      sourceNodeId: string;
      targetNodeId: string;
      type: Prisma.RelationshipUncheckedCreateInput["type"];
      status?: Prisma.RelationshipUncheckedCreateInput["status"];
    };
    accessLevel: SharedTreeAccessLevel;
    maxGenerationDepth: number | null;
    audience: SharedTreeAudience;
    recipientIds: string[];
    now: Date;
  }) {
    return this.db.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: {
          id: input.invitationId,
          treeId: input.hostTreeId,
          sourceTreeId: input.sourceTreeId,
          invitedUserId: input.userId,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: input.now },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: input.now,
        },
      });

      if (claimed.count !== 1) return null;

      const [anchor, sourceNode, existingLink] = await Promise.all([
        tx.treeNode.findFirst({
          where: { id: input.connectedNodeId, treeId: input.hostTreeId, deletedAt: null },
          select: { id: true },
        }),
        tx.treeNode.findFirst({
          where: {
            id: input.sourceNodeId,
            treeId: input.sourceTreeId,
            linkedUserId: input.userId,
            deletedAt: null,
          },
          select: { id: true },
        }),
        tx.treeNode.findFirst({
          where: { treeId: input.hostTreeId, linkedUserId: input.userId, deletedAt: null },
          select: { id: true },
        }),
      ]);

      if (!anchor || !sourceNode) throw new TreeNodeNotFoundError();
      if (existingLink) throw new NodeAlreadyLinkedError();

      const nameParts = input.profileName.trim().split(/\s+/);
      const linkedNode = await tx.treeNode.create({
        data: {
          treeId: input.hostTreeId,
          linkedUserId: input.userId,
          firstName: nameParts[0] || "Family member",
          lastName: nameParts.length > 1 ? nameParts.slice(1).join(" ") : null,
          displayName: input.profileName.trim(),
        },
      });

      await tx.relationship.create({
        data: {
          treeId: input.hostTreeId,
          createdById: input.inviterId,
          sourceNodeId:
            input.relationship.sourceNodeId === input.connectedNodeId
              ? input.connectedNodeId
              : linkedNode.id,
          targetNodeId:
            input.relationship.targetNodeId === input.connectedNodeId
              ? input.connectedNodeId
              : linkedNode.id,
          type: input.relationship.type,
          status: input.relationship.status,
        },
      });

      return tx.invitation.update({
        where: { id: input.invitationId },
        data: {
          linkedNodeId: linkedNode.id,
          sharedAccessLevel: input.accessLevel,
          maxGenerationDepth: input.maxGenerationDepth,
          sharedAudience: input.audience,
          sharedRecipients: {
            create: input.recipientIds.map((userId) => ({ userId })),
          },
        },
        include: { sharedRecipients: { select: { userId: true } } },
      });
    });
  }

  async revokeNodeLinkInvitation(invitationId: string, now: Date) {
    return this.db.invitation.update({
      where: {
        id: invitationId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        revokedAt: null,
      },
      data: {
        revokedAt: now,
      },
    });
  }

  async revokeNodeLinkHostAccess(invitationId: string, now: Date) {
    return this.db.invitation.update({
      where: {
        id: invitationId,
        kind: InvitationKind.NODE_LINK,
        status: InvitationStatus.ACCEPTED,
        hostAccessRevokedAt: null,
      },
      data: { hostAccessRevokedAt: now },
    });
  }

  async updateInvitationStatus(
    invitationId: string,
    data: Prisma.InvitationUpdateInput
  ): Promise<Invitation> {
    return this.db.invitation.update({
      where: { id: invitationId },
      data,
    });
  }
 
  // ===== TREE MEMBERS (CONTRIBUTORS) =====
 
  async createTreeMember(
    treeId: string,
    userId: string,
    role: Prisma.TreeMemberCreateInput["role"]
  ): Promise<TreeMember> {
    return this.db.treeMember.create({
      data: {
        role,
        tree: { connect: { id: treeId } },
        user: { connect: { id: userId } },
      },
    });
  }
 
  async findTreeMember(treeId: string, userId: string): Promise<TreeMember | null> {
    return this.db.treeMember.findUnique({
      where: {
        treeId_userId: { treeId, userId },
      },
    });
  }
 
  async findTreeMembersByTree(treeId: string): Promise<TreeMember[]> {
    return this.db.treeMember.findMany({
      where: { treeId },
      orderBy: { joinedAt: "asc" },
    });
  }
 
  async updateTreeMemberRole(
    treeId: string,
    userId: string,
    role: Prisma.TreeMemberUpdateInput["role"]
  ): Promise<TreeMember> {
    return this.db.treeMember.update({
      where: {
        treeId_userId: { treeId, userId },
      },
      data: { role },
    });
  }
 
  async deleteTreeMember(treeId: string, userId: string): Promise<TreeMember> {
    return this.db.treeMember.delete({
      where: {
        treeId_userId: { treeId, userId },
      },
    });
  }

  /**
   * People for the family-wide timeline: everyone not deleted, with the fields
   * the derived birth/death/marriage events are read from.
   */
  async findTimelineNodes(treeId: string) {
    return this.db.treeNode.findMany({
      where: { treeId, deletedAt: null },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        displayName: true,
        avatarUrl: true,
        birthDate: true,
        birthPlace: true,
        deathDate: true,
        deathPlace: true,
        familyProfile: { select: { marriageDate: true } },
      },
      orderBy: { createdAt: "asc" },
    });
  }

  /**
   * ACTIVE spouse/partner relationships for the family-wide timeline. Undated
   * ones are included: they pair a couple for the marriageDate fallback.
   */
  async findTimelineRelationships(treeId: string) {
    return this.db.relationship.findMany({
      where: {
        treeId,
        status: "ACTIVE",
        type: { in: ["SPOUSE", "PARTNER"] },
      },
      select: {
        id: true,
        type: true,
        status: true,
        startDate: true,
        sourceNodeId: true,
        targetNodeId: true,
      },
    });
  }

  /**
   * Custom timeline events for the whole tree, each once, with the people who
   * took part (not deleted) and their photographs.
   */
  async findTimelineCustomEvents(treeId: string) {
    return this.db.timelineEvent.findMany({
      where: { treeId, deletedAt: null, source: "CUSTOM", eventDate: { not: null } },
      include: {
        participants: {
          where: { node: { deletedAt: null } },
          include: {
            node: {
              select: { id: true, firstName: true, lastName: true, displayName: true, avatarUrl: true },
            },
          },
        },
        media: { orderBy: { sortOrder: "asc" } },
      },
    });
  }
 
  /**
   * Simplified node list for graph visualization — just what's
   * needed to draw a box (id + display label).
   */
  async findNodesForGraph(
  treeId: string,
): Promise<Pick<TreeNode, "id" | "firstName" | "lastName" | "displayName">[]> {
  return this.db.treeNode.findMany({
    where: { treeId, deletedAt: null },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      displayName: true,
    },
  });
}
 
  /**
   * Counts used for the analytics endpoint. Run together so the
   * service layer can Promise.all them.
   */
  async countNodes(treeId: string): Promise<number> {
    return this.db.treeNode.count({
      where: { treeId, deletedAt: null },
    });
  }
 
  async countRelationships(treeId: string): Promise<number> {
    return this.db.relationship.count({
      where: { treeId },
    });
  }
 
  async countContributors(treeId: string): Promise<number> {
    return this.db.treeMember.count({
      where: { treeId },
    });
  }
 
  async countStories(treeId: string): Promise<number> {
    return this.db.story.count({
      where: { treeId, deletedAt: null },
    });
  }

}
