// src/modules/tree/tree.service.ts

import slugify from "slugify";
import { invitationSender, usernamePattern } from "@/lib/username";

import { env } from "@/config/env";
import { assertEmailDeliveryConfigured, EmailConfigurationError, sendTreeInvitationEmail } from "@/lib/email";

import { TreeRepository } from "./tree.repository";
import { CreateTreeInput, UpdateTreeInput, CreateTreeNodeInput, UpdateTreeNodeInput } from "./tree.types";
import {
  TreeAlreadyExistsError,
  TreeNotFoundError,
  TreeNodeNotFoundError
} from "./tree.errors";
import { RELATIONSHIP_TYPES_BY_TREE_TYPE } from "./tree.constants";
import { CreateRelationshipInput, UpdateRelationshipInput } from "./tree.types";
import {
  RelationshipNotFoundError,
  InvalidRelationshipTypeError,
  NodeNotInTreeError,
  RelationshipAlreadyExistsError
} from "./tree.errors";
import { UpdateFamilyProfileInput } from "./tree.types";
import { InvalidTreeTypeForProfileError, InvalidTreeOperationError } from "./tree.errors";
import { TreeType, RelationshipType } from "@prisma/client";
import { UpdateOrganizationProfileInput, UpdateTribeProfileInput } from "./tree.types";

import crypto from "crypto";
import {
  InviteContributorInput,
  UpdateContributorRoleInput,
} from "./tree.types";
import {
  InvitationNotFoundError,
  InvitationExpiredError,
  InvitationAlreadyProcessedError,
  InvitationAlreadyPendingError,
  InvitationRecipientMismatchError,
  CannotInviteSelfError,
  InvalidInvitationInputError,
  InvitationEmailDeliveryError,
  UserNotFoundError,
  ContributorNotFoundError,
  ContributorAlreadyExistsError,
} from "./tree.errors";
import { Invitation, Tree, TreeMemberRole, InvitationStatus } from "@prisma/client";
import {
  canDeleteTree,
  canEditTree,
  canInviteMembers,
  canManageMembers,
  canViewTree,
  isAdmin,
} from "./tree.permissions";
import { InsufficientPermissionsError } from "./tree.errors";
import { GraphNode, GraphEdge, TreeAnalytics } from "./tree.validator";
import {
  deriveTimelineEvents,
  serializeCustomEvent,
  sortTimelineEvents,
  type CustomEventRow,
  type TimelineEventDto,
  type TimelineResponse,
} from "@/lib/tree/timeline-events";
import { DerivedRelationshipsRequireFamilyTreeError } from "./tree.errors";
import {
  deriveDeletedConnectorEdges,
  deriveRelationships,
  DerivedRelationship,
} from "./relationship-deriver";



export class TreeService {
  constructor(private readonly treeRepository: TreeRepository) {}

  /**
   * Creates a tree, derives a stable slug from the tree name,
   * and assigns the current user as the owner.
   */
  async createTree(data: CreateTreeInput, ownerId: string) {
    const slug = slugify(data.name, {
      lower: true,
      strict: true,
      trim: true,
    });

    const slugExists = await this.treeRepository.slugExists(slug);

    if (slugExists) {
      throw new TreeAlreadyExistsError(data.name);
    }

    return this.treeRepository.create({
      ...data,
      slug,
      owner: {
        connect: {
          id: ownerId,
        },
      },
    });
  }

  /**
   * Loads a tree together with the caller's role in it.
   *
   * Owners are resolved from tree.ownerId, everyone else needs a TreeMember
   * row. Anyone without access (and soft-deleted trees) gets
   * TreeNotFoundError, so tree ids cannot be probed.
   */
  private async loadTreeWithRole(treeId: string, userId: string) {
    const tree = await this.treeRepository.findById(treeId);

    if (!tree || tree.deletedAt) {
      throw new TreeNotFoundError();
    }

    const role = userId ? await this.resolveMemberRole(tree, userId) : null;

    if (!role || !canViewTree(role)) {
      throw new TreeNotFoundError();
    }

    return { tree, role };
  }

  /**
   * Loads a tree the caller is allowed to VIEW. Every read path goes through
   * here, so this is the single place that decides who can see a tree.
   */
  async getTreeById(treeId: string, userId: string) {
    const { tree } = await this.loadTreeWithRole(treeId, userId);

    return tree;
  }

  async getTreeLayoutOffsets(treeId: string, userId: string) {
    await this.getTreeById(treeId, userId);
    return this.treeRepository.findLayoutOffsets(treeId, userId);
  }

  async saveTreeLayoutOffsets(
    treeId: string,
    userId: string,
    offsets: Record<string, number>,
  ) {
    await this.getTreeById(treeId, userId);
    return this.treeRepository.upsertLayoutOffsets(treeId, userId, offsets);
  }

  /**
   * Loads a tree and requires the caller's role to pass `allowed`.
   * Throws InsufficientPermissionsError (403) for members who lack the role.
   */
  private async requireRole(
    treeId: string,
    userId: string,
    allowed: (role: TreeMemberRole) => boolean,
    action: string
  ) {
    const { tree, role } = await this.loadTreeWithRole(treeId, userId);

    if (!allowed(role)) {
      throw new InsufficientPermissionsError(action);
    }

    return tree;
  }

  /** Public permission guard for routes that upload assets before attaching them to a node. */
  async assertCanEditTree(treeId: string, userId: string, action = "edit this tree") {
    await this.requireRole(treeId, userId, canEditTree, action);
  }

  async assertCanSuggestProfile(treeId: string, userId: string) {
    await this.requireRole(
      treeId,
      userId,
      (role) => role === TreeMemberRole.CONTRIBUTOR,
      "suggest profile changes in this tree",
    );
  }

  async assertCanUploadProfileSuggestion(treeId: string, userId: string) {
    await this.requireRole(
      treeId,
      userId,
      (role) => canEditTree(role) || role === TreeMemberRole.CONTRIBUTOR,
      "add profile photos to this tree",
    );
  }

  async getProfileSuggestionAccess(treeId: string, userId: string) {
    const { role } = await this.loadTreeWithRole(treeId, userId);
    return {
      canSuggest: role === TreeMemberRole.CONTRIBUTOR,
      canReview: canEditTree(role),
    };
  }

  /**
   * Access for a person's timeline: the caller must be able to VIEW the tree,
   * which must be a FAMILY tree. `canEdit` uses the same rule as
   * assertCanEditTree, so the UI and the write endpoints cannot disagree.
   */
  async getFamilyTimelineAccess(treeId: string, userId: string) {
    const { tree, role } = await this.loadTreeWithRole(treeId, userId);

    if (tree.type !== TreeType.FAMILY) {
      throw new InvalidTreeTypeForProfileError(TreeType.FAMILY, tree.type);
    }

    return { tree, canEdit: canEditTree(role) };
  }

  /**
   * Loads a tree by slug for public or route-based lookups.
   */
  async getTreeBySlug(slug: string) {
    const tree = await this.treeRepository.findBySlug(slug);

    if (!tree) {
      throw new TreeNotFoundError();
    }

    return tree;
  }

  /**
   * Returns all trees owned by a user.
   */
  async getUserTrees(ownerId: string) {
    return this.treeRepository.findByOwner(ownerId);
  }

  /**
   * Updates editable tree fields.
   *
   * First verifies that the tree exists and that the
   * current user is passed into the access-check layer.
   */
  async updateTree(
    id: string,
    userId: string,
    data: UpdateTreeInput
  ) {
    await this.requireRole(id, userId, isAdmin, "update this tree");

    return this.treeRepository.update(id, data);
  }

  /**
   * Marks the tree as archived so it is hidden from
   * normal use without removing the database record.
   */
  async archiveTree(id: string, userId: string) {
    await this.requireRole(id, userId, isAdmin, "archive this tree");

    return this.treeRepository.update(id, {
      isArchived: true,
    });
  }

  /**
   * Reverses an archive operation by restoring the tree.
   */
  async restoreTree(id: string, userId: string) {
    await this.requireRole(id, userId, isAdmin, "restore this tree");

    return this.treeRepository.restore(id);
  }

  /**
   * Soft deletes a tree so the record can potentially
   * be recovered later.
   */
  async deleteTree(treeId: string, userId: string) {
    await this.requireRole(treeId, userId, canDeleteTree, "delete this tree");

    return this.treeRepository.softDelete(treeId);
  }

  /**
   * Adds a node (person) to a tree.
   * Confirms the tree exists first so nodes can't be attached to
   * a tree that was never created (or has since been deleted).
   */
  async addTreeNode(
    treeId: string,
    userId: string,
    data: CreateTreeNodeInput,
    options: { linkToCurrentUser?: boolean } = {}
  ) {
    await this.requireRole(treeId, userId, canEditTree, "add people to this tree");

    // linkedUserId is never taken from the request: the server decides who a
    // node is linked to. Strip it in case a caller passes it anyway.
    const fields = { ...data };
    delete fields.linkedUserId;

    if (options.linkToCurrentUser) {
      const existing = await this.treeRepository.findNodeByLinkedUser(treeId, userId);

      if (existing) {
        throw new InvalidTreeOperationError(
          "You are already linked to a person in this tree."
        );
      }

      return this.treeRepository.createNode(treeId, {
        ...fields,
        linkedUser: { connect: { id: userId } },
      });
    }

    return this.treeRepository.createNode(treeId, fields);
  }
 
  /**
   * Loads a single node for a caller who has view access to the tree.
   */
  async getTreeNode(treeId: string, nodeId: string, userId: string) {
    await this.getTreeById(treeId, userId);

    return this.getTreeNodeById(treeId, nodeId);
  }

  /**
   * Loads a single node, scoped to its tree.
   * Does NOT check access: callers must have verified it already.
   */
  async getTreeNodeById(treeId: string, nodeId: string) {
    const node = await this.treeRepository.findNodeById(treeId, nodeId);
 
    if (!node) {
      throw new TreeNodeNotFoundError();
    }
 
    return node;
  }
 
  /**
   * Returns all nodes for a tree.
   */
  async getTreeNodes(treeId: string, userId: string) {
    await this.getTreeById(treeId, userId);
 
    return this.treeRepository.findNodesByTree(treeId);
  }
 
  /**
   * Updates editable node fields.
   */
  async updateTreeNode(
    treeId: string,
    nodeId: string,
    userId: string,
    data: UpdateTreeNodeInput
  ) {
    await this.requireRole(treeId, userId, canEditTree, "edit people in this tree");
    await this.getTreeNodeById(treeId, nodeId);

    // linkedUserId is not editable through this path (see addTreeNode).
    const fields = { ...data };
    delete fields.linkedUserId;
 
    return this.treeRepository.updateNodeWithHistory(treeId, nodeId, userId, fields);
  }
 
  /**
   * Soft deletes a node so the record can potentially be
   * recovered later.
   */
  async deleteTreeNode(treeId: string, nodeId: string, userId: string) {
    await this.requireRole(treeId, userId, canEditTree, "remove people from this tree");
    const node = await this.getTreeNodeById(treeId, nodeId);
    const treeNodes = await this.treeRepository.findNodesForRelationshipGraph(treeId);
    const hasLinkedViewerNode = treeNodes.some((treeNode) => treeNode.linkedUserId === userId);
    const isFallbackViewerNode =
      !hasLinkedViewerNode &&
      (await this.treeRepository.findNodesByTree(treeId))[0]?.id === nodeId;

    if (node.linkedUserId === userId || isFallbackViewerNode) {
      throw new InvalidTreeOperationError("The You node cannot be deleted.");
    }
 
    return this.treeRepository.softDeleteNode(nodeId);
  }

  /**
   * Creates a relationship between two nodes in a tree.
   *
   * Validates, in order:
   * 1. The tree exists
   * 2. Both nodes exist and actually belong to this tree
   * 3. The relationship type is valid for this tree's type
   *    (e.g. rejects MANAGER inside a FAMILY tree)
   * 4. The same relationship doesn't already exist
   */
  async createRelationship(
    treeId: string,
    userId: string,
    data: CreateRelationshipInput
  ) {
    const tree = await this.requireRole(
      treeId,
      userId,
      canEditTree,
      "edit relationships in this tree"
    );
 
    const allowedTypes = RELATIONSHIP_TYPES_BY_TREE_TYPE[tree.type];
    if (!allowedTypes.includes(data.type)) {
      throw new InvalidRelationshipTypeError(data.type, tree.type);
    }
 
    const [sourceNode, targetNode] = await Promise.all([
      this.treeRepository.findNodeById(treeId, data.sourceNodeId),
      this.treeRepository.findNodeById(treeId, data.targetNodeId),
    ]);
 
    if (!sourceNode || !targetNode) {
      throw new NodeNotInTreeError();
    }
 
    const alreadyExists = await this.treeRepository.relationshipExists(
      data.sourceNodeId,
      data.targetNodeId,
      data.type
    );
 
    if (alreadyExists) {
      throw new RelationshipAlreadyExistsError();
    }
 
    if (data.type === "SIBLING" || data.type === "PARENT") {
      return this.treeRepository.createFamilyLink(treeId, userId, data);
    }
    return this.treeRepository.createRelationship(treeId, userId, data);
  }
 
  /**
   * Loads a single relationship, scoped to its tree.
   */
  async getRelationshipById(treeId: string, relationshipId: string, userId: string) {
    await this.getTreeById(treeId, userId);

    return this.findRelationshipOrThrow(treeId, relationshipId);
  }

  /**
   * Loads a relationship scoped to its tree. Does NOT check access.
   */
  private async findRelationshipOrThrow(treeId: string, relationshipId: string) {
    const relationship = await this.treeRepository.findRelationshipById(
      treeId,
      relationshipId
    );
 
    if (!relationship) {
      throw new RelationshipNotFoundError();
    }
 
    return relationship;
  }
 
  /**
   * Returns all relationships for a tree, optionally filtered
   * to those involving a specific node.
   */
  async getTreeRelationships(treeId: string, userId: string, nodeId?: string) {
    await this.getTreeById(treeId, userId);
 
    const relationships = await this.treeRepository.findRelationshipsByTree(treeId, nodeId);
    // Older trees stored a longer description for this spouse status.
    return relationships.map(link =>
      link.type === RelationshipType.SPOUSE && link.label === "Marriage ended by death"
        ? { ...link, label: "Widowed" }
        : link
    );
  }
 
    async updateRelationship(
    treeId: string,
    relationshipId: string,
    userId: string,
    data: UpdateRelationshipInput
  ) {
    const tree = await this.requireRole(treeId, userId, canEditTree, "edit relationships in this tree");
    const existing = await this.findRelationshipOrThrow(treeId, relationshipId);
    const { connection, ...metadata } = data;
    if (connection) {
      if (!RELATIONSHIP_TYPES_BY_TREE_TYPE[tree.type].includes(connection.type)) {
        throw new InvalidRelationshipTypeError(connection.type, tree.type);
      }
      const pair = new Set([existing.sourceNodeId, existing.targetNodeId]);
      if (!pair.has(connection.sourceNodeId) || !pair.has(connection.targetNodeId) ||
          connection.sourceNodeId === connection.targetNodeId) {
        throw new InvalidTreeOperationError("Keep the same two people when editing a relationship.");
      }
      return this.treeRepository.changeConnection(existing, {
        ...metadata, ...connection,
        parentKind: connection.parentKind ?? null,
        label: connection.label ?? null,
      });
    }
    if (data.label !== undefined && existing.type !== RelationshipType.OTHER) {
      throw new InvalidTreeOperationError("A label can only be set on an OTHER relationship.");
    }
 
    return this.treeRepository.updateRelationship(relationshipId, metadata);
  }
 
  /**
   * Deletes a relationship.
   */
  async deleteRelationship(treeId: string, relationshipId: string, userId: string) {
    await this.requireRole(treeId, userId, canEditTree, "edit relationships in this tree");
    await this.findRelationshipOrThrow(treeId, relationshipId);
 
    return this.treeRepository.deleteRelationship(relationshipId);
  }

  /**
   * Fetches a node's family profile.
   * Validates the tree is actually FAMILY type before doing
   * anything else — a profile shouldn't be readable on an
   * ORGANIZATION or TRIBE tree's node.
   */
  async getFamilyProfile(treeId: string, userId: string, nodeId: string) {
    const tree = await this.getTreeById(treeId, userId);
 
    if (tree.type !== TreeType.FAMILY) {
      throw new InvalidTreeTypeForProfileError(TreeType.FAMILY, tree.type);
    }
 
    await this.getTreeNodeById(treeId, nodeId);
 
    return this.treeRepository.findFamilyProfileByNodeId(nodeId);
  }
 
  /**
   * Creates or updates a node's family profile.
   */
  async updateFamilyProfile(
    treeId: string,
    userId: string,
    nodeId: string,
    data: UpdateFamilyProfileInput
  ) {
    const tree = await this.requireRole(
      treeId,
      userId,
      canEditTree,
      "edit profiles in this tree"
    );
 
    if (tree.type !== TreeType.FAMILY) {
      throw new InvalidTreeTypeForProfileError(TreeType.FAMILY, tree.type);
    }
 
    await this.getTreeNodeById(treeId, nodeId);
 
    return this.treeRepository.upsertFamilyProfileWithHistory(treeId, nodeId, userId, data);
  }

   // ===== ORGANIZATION PROFILE =====
 
  async getOrganizationProfile(treeId: string, userId: string, nodeId: string) {
    const tree = await this.getTreeById(treeId, userId);
 
    if (tree.type !== TreeType.ORGANIZATION) {
      throw new InvalidTreeTypeForProfileError(TreeType.ORGANIZATION, tree.type);
    }
 
    await this.getTreeNodeById(treeId, nodeId);
 
    return this.treeRepository.findOrganizationProfileByNodeId(nodeId);
  }
 
  async updateOrganizationProfile(
    treeId: string,
    userId: string,
    nodeId: string,
    data: UpdateOrganizationProfileInput
  ) {
    const tree = await this.requireRole(
      treeId,
      userId,
      canEditTree,
      "edit profiles in this tree"
    );
 
    if (tree.type !== TreeType.ORGANIZATION) {
      throw new InvalidTreeTypeForProfileError(TreeType.ORGANIZATION, tree.type);
    }
 
    await this.getTreeNodeById(treeId, nodeId);
 
    return this.treeRepository.upsertOrganizationProfile(nodeId, data);
  }
 
  // ===== TRIBE PROFILE =====
 
  async getTribeProfile(treeId: string, userId: string, nodeId: string) {
    const tree = await this.getTreeById(treeId, userId);
 
    if (tree.type !== TreeType.TRIBE) {
      throw new InvalidTreeTypeForProfileError(TreeType.TRIBE, tree.type);
    }
 
    await this.getTreeNodeById(treeId, nodeId);
 
    return this.treeRepository.findTribeProfileByNodeId(nodeId);
  }
 
  async updateTribeProfile(
    treeId: string,
    userId: string,
    nodeId: string,
    data: UpdateTribeProfileInput
  ) {
    const tree = await this.requireRole(
      treeId,
      userId,
      canEditTree,
      "edit profiles in this tree"
    );
 
    if (tree.type !== TreeType.TRIBE) {
      throw new InvalidTreeTypeForProfileError(TreeType.TRIBE, tree.type);
    }
 
    await this.getTreeNodeById(treeId, nodeId);
 
    return this.treeRepository.upsertTribeProfile(nodeId, data);
  }
  
  private async resolveMemberRole(
    tree: Tree,
    userId: string
  ): Promise<TreeMemberRole | null> {
    if (tree.ownerId === userId) {
      return TreeMemberRole.OWNER;
    }
 
    const member = await this.treeRepository.findTreeMember(tree.id, userId);
    return member?.role ?? null;
  }
 
  /**
   * Makes sure the tree owner has an actual TreeMember row, so they
   * show up in contributor lists like everyone else. Trees created
   * before this existed won't have one yet — this backfills it
   * the first time it's needed, instead of requiring a migration.
   */
  private async ensureOwnerMembership(tree: Tree) {
    const existing = await this.treeRepository.findTreeMember(tree.id, tree.ownerId);
 
    if (!existing) {
      await this.treeRepository.createTreeMember(
        tree.id,
        tree.ownerId,
        TreeMemberRole.OWNER
      );
    }
  }
 
  /**
   * Creates an invitation for someone to join a tree as a contributor.
   * Only OWNER/ADMIN can invite.
   */
  private async getTreeForInvitation(treeId: string, userId: string) {
    const tree = await this.getTreeById(treeId, userId);
    const role = await this.resolveMemberRole(tree, userId);

    if (!role || !canInviteMembers(role)) {
      throw new InsufficientPermissionsError("invite contributors");
    }

    const inviter = await this.treeRepository.findUserById(userId);
    if (!inviter) throw new UserNotFoundError();
    if (!inviter.username || !usernamePattern.test(inviter.username)) {
      throw new InvalidInvitationInputError("Choose a unique username before sending invitations.");
    }
    return { tree, inviter };
  }

  private getInvitationUrl(token: string) {
    if (!env.NEXT_PUBLIC_SITE_URL) {
      throw new EmailConfigurationError(
        "Invitation email is unavailable: configure NEXT_PUBLIC_SITE_URL.",
      );
    }

    return new URL(
      `/invitations/tree/${encodeURIComponent(token)}`,
      env.NEXT_PUBLIC_SITE_URL,
    ).toString();
  }

  private async sendContributorInvitationEmail(
    invitation: Invitation,
    treeName: string,
    inviterName: string,
    invitationUrl: string,
  ) {
    if (!invitation.email) {
      throw new InvalidInvitationInputError("The invitation has no recipient email address.");
    }

    try {
      await sendTreeInvitationEmail({
        email: invitation.email,
        inviterName,
        treeName,
        role: invitation.role,
        invitationUrl,
        expiresAt: invitation.expiresAt,
      });
    } catch (error) {
      console.error("[tree.invitation] Email delivery failed.", {
        invitationId: invitation.id,
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
      throw new InvitationEmailDeliveryError(invitation.id);
    }
  }

  async inviteContributor(
    treeId: string,
    invitedById: string,
    data: InviteContributorInput
  ) {
    const { tree, inviter } = await this.getTreeForInvitation(treeId, invitedById);
 
    const emailInput = data.email?.trim().toLowerCase();
    if (Boolean(emailInput) === Boolean(data.invitedUserId)) {
      throw new InvalidInvitationInputError(
        "Provide either an email address or an existing FamilyScript user.",
      );
    }

    const invitee = data.invitedUserId
      ? await this.treeRepository.findUserById(data.invitedUserId)
      : emailInput
        ? await this.treeRepository.findUserByEmail(emailInput)
        : null;

    if (data.invitedUserId && !invitee) {
      throw new UserNotFoundError();
    }


    const email = (invitee?.email ?? emailInput)?.trim().toLowerCase();

    if (!email) {
      throw new InvalidInvitationInputError("The invitation recipient could not be resolved.");
    }

    if (email === inviter.email.toLowerCase()) {
      throw new CannotInviteSelfError();
    }

    if (invitee?.id === invitedById) {
      throw new CannotInviteSelfError();
    }

    const invitationRole = data.role ?? TreeMemberRole.VIEWER;
    if (invitationRole === TreeMemberRole.OWNER) {
      throw new InvalidInvitationInputError("You cannot invite someone as the tree owner.");
    }

    const now = new Date();
    if (invitee && await this.treeRepository.findTreeMember(treeId, invitee.id)) {
      throw new ContributorAlreadyExistsError();
    }

    const pendingInvitation = await this.treeRepository.findPendingInvitation(
      treeId,
      email,
      invitee?.id ?? null,
      now,
    );
    if (pendingInvitation) {
      throw new InvitationAlreadyPendingError();
    }

    assertEmailDeliveryConfigured();
    const token = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const invitationUrl = this.getInvitationUrl(token);
 
    const invitation = await this.treeRepository.createInvitation(treeId, invitedById, {
      email,
      invitedUserId: invitee?.id ?? null,
      role: invitationRole,
      token,
      expiresAt,
    });
 
    await this.sendContributorInvitationEmail(
      invitation,
      tree.name,
      invitationSender(inviter),
      invitationUrl,
    );

    return invitation;
  }

  async resendContributorInvitation(
    treeId: string,
    invitationId: string,
    requestedById: string,
  ) {
    const { tree, inviter } = await this.getTreeForInvitation(treeId, requestedById);
    const invitation = await this.treeRepository.findInvitationById(treeId, invitationId);

    if (!invitation) {
      throw new InvitationNotFoundError();
    }
    if (invitation.status !== InvitationStatus.PENDING) {
      throw new InvitationAlreadyProcessedError(invitation.status);
    }

    const now = new Date();
    if (invitation.expiresAt <= now) {
      await this.treeRepository.updateInvitationStatus(invitation.id, {
        status: InvitationStatus.EXPIRED,
      });
      throw new InvitationExpiredError();
    }


    assertEmailDeliveryConfigured();
    const invitationUrl = this.getInvitationUrl(invitation.token);
    await this.sendContributorInvitationEmail(
      invitation,
      tree.name,
      invitationSender(inviter),
      invitationUrl,
    );

    return invitation;
  }
 
  /**
   * Accepts an invitation, turning it into a TreeMember for the
   * accepting user.
   */
  async acceptInvitation(token: string, userId: string) {
    const invitation = await this.treeRepository.findInvitationByToken(token);
 
    if (!invitation) {
      throw new InvitationNotFoundError();
    }
 
    const user = await this.treeRepository.findUserById(userId);
    if (!user) {
      throw new UserNotFoundError();
    }

    const userEmail = user.email.trim().toLowerCase();
    if (
      (invitation.invitedUserId && invitation.invitedUserId !== userId) ||
      (!invitation.invitedUserId &&
        (!invitation.email || invitation.email.trim().toLowerCase() !== userEmail))
    ) {
      throw new InvitationRecipientMismatchError();
    }

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new InvitationAlreadyProcessedError(invitation.status);
    }
 
    const now = new Date();
    if (invitation.expiresAt <= now) {
      await this.treeRepository.updateInvitationStatus(invitation.id, {
        status: InvitationStatus.EXPIRED,
      });
      throw new InvitationExpiredError();
    }
 
    const existingMember = await this.treeRepository.findTreeMember(
      invitation.treeId,
      userId
    );
 
    if (existingMember) {
      throw new ContributorAlreadyExistsError();
    }
 
    const member = await this.treeRepository.acceptInvitationTransaction({
      invitationId: invitation.id,
      treeId: invitation.treeId,
      userId,
      email: userEmail,
      role: invitation.role,
      now,
    });

    if (!member) {
      const current = await this.treeRepository.findInvitationByToken(token);
      if (!current) {
        throw new InvitationNotFoundError();
      }
      if (current.status !== InvitationStatus.PENDING) {
        throw new InvitationAlreadyProcessedError(current.status);
      }
      if (current.expiresAt <= now) {
        await this.treeRepository.updateInvitationStatus(current.id, {
          status: InvitationStatus.EXPIRED,
        });
        throw new InvitationExpiredError();
      }
      throw new InvitationRecipientMismatchError();
    }
 
    return member;
  }
 
  /**
   * Lists all contributors (tree members) on a tree, including
   * the owner (backfilled automatically if missing).
   */
  async getContributors(treeId: string, userId: string) {
    const tree = await this.getTreeById(treeId, userId);
 
    await this.ensureOwnerMembership(tree);
 
    return this.treeRepository.findTreeMembersByTree(treeId);
  }
 
  /**
   * Updates a contributor's role. Only OWNER/ADMIN can do this.
   */
  async updateContributorRole(
    treeId: string,
    userId: string,
    targetUserId: string,
    data: UpdateContributorRoleInput
  ) {
    const tree = await this.getTreeById(treeId, userId);
 
    const role = await this.resolveMemberRole(tree, userId);
    if (!role || !canManageMembers(role)) {
      throw new InsufficientPermissionsError("manage contributor roles");
    }
 
    const member = await this.treeRepository.findTreeMember(treeId, targetUserId);
    if (!member) {
      throw new ContributorNotFoundError();
    }
 
    return this.treeRepository.updateTreeMemberRole(treeId, targetUserId, data.role);
  }
 
  /**
   * Removes a contributor from a tree. Only OWNER/ADMIN can do this.
   */
  async removeContributor(treeId: string, userId: string, targetUserId: string) {
    const tree = await this.getTreeById(treeId, userId);
 
    const role = await this.resolveMemberRole(tree, userId);
    if (!role || !canManageMembers(role)) {
      throw new InsufficientPermissionsError("remove contributors");
    }
 
    const member = await this.treeRepository.findTreeMember(treeId, targetUserId);
    if (!member) {
      throw new ContributorNotFoundError();
    }
 
    return this.treeRepository.deleteTreeMember(treeId, targetUserId);
  }

  /**
   * Family-wide timeline for the Editorial view: derived birth, death,
   * marriage and partnership events plus custom events, each listed once,
   * oldest first, optionally bounded by a from/to range.
   *
   * Requires view access to a FAMILY tree. `viewer.canEdit` follows the same
   * rule as the write endpoints.
   */
  async getTreeTimeline(
    treeId: string,
    userId: string,
    range: { from?: Date; to?: Date }
  ): Promise<TimelineResponse> {
    const { canEdit } = await this.getFamilyTimelineAccess(treeId, userId);

    const [nodes, relationships, customRows] = await Promise.all([
      this.treeRepository.findTimelineNodes(treeId),
      this.treeRepository.findTimelineRelationships(treeId),
      this.treeRepository.findTimelineCustomEvents(treeId),
    ]);

    const derived = deriveTimelineEvents({
      nodes: nodes.map(({ familyProfile, ...node }) => ({
        ...node,
        marriageDate: familyProfile?.marriageDate ?? null,
      })),
      relationships,
    });

    const custom = customRows
      .map((row) => serializeCustomEvent(row as CustomEventRow))
      .filter((event): event is TimelineEventDto => event !== null);

    const events = [...derived, ...custom].filter((event) => {
      const time = new Date(event.eventDate).getTime();
      if (range.from && time < range.from.getTime()) return false;
      if (range.to && time > range.to.getTime()) return false;
      return true;
    });

    return { events: sortTimelineEvents(events), viewer: { canEdit } };
  }

  /**
   * Returns nodes/edges shaped for graph visualization.
   */
  async getTreeGraph(treeId: string, userId: string) {
    const tree = await this.getTreeById(treeId, userId);
 
    const [nodes, relationshipNodes, relationships] = await Promise.all([
      this.treeRepository.findNodesForGraph(treeId),
      this.treeRepository.findNodesForRelationshipGraph(treeId),
      this.treeRepository.findRelationshipsByTree(treeId),
    ]);
    const activeNodeIds = new Set(nodes.map((node) => node.id));
 
    const graphNodes: GraphNode[] = nodes.map((node) => ({
      id: node.id,
      label: node.displayName ?? `${node.firstName} ${node.lastName}`.trim(),
    }));
 
    const graphEdges: GraphEdge[] = relationships
      .filter((rel) => activeNodeIds.has(rel.sourceNodeId) && activeNodeIds.has(rel.targetNodeId))
      .map((rel) => ({
        id: rel.id,
        source: rel.sourceNodeId,
        target: rel.targetNodeId,
        type: rel.type,
      }));
    const derivedEdges: GraphEdge[] =
      tree.type === TreeType.FAMILY
        ? deriveDeletedConnectorEdges(relationshipNodes, relationships).map((edge) => ({
          id: edge.id,
          source: edge.sourceNodeId,
          target: edge.targetNodeId,
          type: RelationshipType.OTHER,
          label: edge.label,
          derived: true,
        }))
        : [];
    const viewerNodeId =
      relationshipNodes.find((node) => node.linkedUserId === userId && node.deletedAt === null)?.id ??
      relationshipNodes.find((node) => node.linkedUserId === userId)?.id ??
      null;
    const connectorNodes = relationshipNodes
      .filter((node) => node.deletedAt !== null)
      .map((node) => ({
        id: node.id,
        gender: node.gender,
      }));

    return {
      nodes: graphNodes,
      edges: graphEdges,
      derivedEdges,
      viewerNodeId,
      connectorNodes,
      supportsDerivedRelationships: tree.type === TreeType.FAMILY,
    };
  }
 
  /**
   * Aggregate counts for the analytics endpoint.
   * booksPublished is always 0 for now — the Book module doesn't
   * exist yet, so there's nothing real to count.
   */
  async getTreeAnalytics(treeId: string, userId: string): Promise<TreeAnalytics> {
    await this.getTreeById(treeId, userId);
 
    const [memberCount, relationshipCount, contributorCount, storiesGenerated] =
      await Promise.all([
        this.treeRepository.countNodes(treeId),
        this.treeRepository.countRelationships(treeId),
        this.treeRepository.countContributors(treeId),
        this.treeRepository.countStories(treeId),
      ]);
 
    return {
      memberCount,
      relationshipCount,
      contributorCount,
      storiesGenerated,
      booksPublished: 0, // TODO: wire up once the Book module exists
    };
  }

  /**
   * Computes genealogical labels (grandparent, cousin, aunt/uncle,
   * in-law, ...) from a node to every other node in the tree.
   * Only supported on FAMILY trees — the relationship types
   * available on ORGANIZATION/TRIBE trees don't form a family graph.
   */
  async getDerivedRelationships(
    treeId: string,
    userId: string,
    nodeId: string
  ): Promise<DerivedRelationship[]> {
    const tree = await this.getTreeById(treeId, userId);

    if (tree.type !== TreeType.FAMILY) {
      throw new DerivedRelationshipsRequireFamilyTreeError(tree.type);
    }

    const [nodes, relationships] = await Promise.all([
      this.treeRepository.findNodesForRelationshipGraph(treeId),
      this.treeRepository.findRelationshipsByTree(treeId),
    ]);

    const rootNode = nodes.find((node) => node.id === nodeId);
    if (
      !rootNode ||
      (rootNode.deletedAt !== null && rootNode.linkedUserId !== userId)
    ) {
      throw new TreeNodeNotFoundError();
    }

    const activeNodeIds = new Set(
      nodes.filter((node) => node.deletedAt === null).map((node) => node.id),
    );
    return deriveRelationships(nodeId, nodes, relationships).filter((relationship) =>
      activeNodeIds.has(relationship.nodeId),
    );
  }

}