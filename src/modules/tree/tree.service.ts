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
import {
  InvitationKind,
  RelationshipStatus,
  RelationshipType,
  SharedTreeAccessLevel,
  SharedTreeAudience,
  TreeType,
} from "@prisma/client";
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
  NodeAlreadyLinkedError,
  TreeAccessDeniedError,
} from "./tree.errors";
import {
  Invitation,
  Relationship,
  SharedNodeMatchDecision,
  Tree,
  TreeMemberRole,
  InvitationStatus,
  TreeNode,
} from "@prisma/client";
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
import { buildRelationshipPayload } from "@/lib/tree/relation-map";
import { filterByGenerationDepth } from "@/lib/tree/shared-generations";
import {
  acceptNodeLinkInvitationSchema,
  inviteNodeLinkSchema,
} from "./tree.validator";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function getEmailDeliveryDiagnostics(error: unknown) {
  const errorRecord = isRecord(error) ? error : null;
  const response = isRecord(errorRecord?.response) ? errorRecord.response : null;
  const data = isRecord(response?.data) ? response.data : null;
  const providerError = isRecord(data?.error) ? data.error : null;
  const nestedErrors = providerError?.errors;
  const firstProviderError =
    Array.isArray(nestedErrors) && isRecord(nestedErrors[0]) ? nestedErrors[0] : null;

  const cause = isRecord(errorRecord?.cause) ? errorRecord.cause : null;
  const details = providerError?.details;
  const detail = Array.isArray(details) ? details.find(item => isRecord(item) && typeof item.reason === "string") : null;
  const reason = detail?.reason ?? firstProviderError?.reason;
  const code = cause?.code ?? errorRecord?.code;
  const status = response?.status ?? errorRecord?.status;

  // Never log the Google request, OAuth credentials, raw message or recipient.
  return {
    errorType: error instanceof Error ? error.name : "UnknownError",
    ...(typeof code === "string" ? { code } : {}),
    ...(typeof status === "number" ? { status } : {}),
    ...(typeof data?.error === "string" ? { providerCode: data.error } : {}),
    ...(typeof providerError?.status === "string"
      ? { providerStatus: providerError.status }
      : {}),
    ...(typeof reason === "string" ? { providerReason: reason } : {}),
  };
}

function deliveryAdvice(info: ReturnType<typeof getEmailDeliveryDiagnostics>) {
  if (info.providerCode === "invalid_grant" || info.providerCode === "invalid_client" || info.status === 401)
    return "Google rejected the sender credentials. An administrator needs to reconnect Gmail.";
  if (info.providerReason === "SERVICE_DISABLED" || info.providerReason === "accessNotConfigured")
    return "The Gmail API is disabled for the configured Google project.";
  if (info.status === 429 || /limit|quota/i.test(info.providerReason ?? ""))
    return "Gmail's sending limit was reached. Please retry later.";
  if (info.status === 403)
    return "Google denied access to send email. An administrator needs to check Gmail permissions.";
  if (info.status === 400)
    return "Gmail rejected the message. Check the recipient address before retrying.";
  if (info.status || info.code || info.errorType === "GaxiosError")
    return "Delivery could not be confirmed. Check your inbox before retrying.";
  return "Email delivery failed. Please retry or contact support.";
}

function normalizedNodeNames(node: Pick<TreeNode, "displayName" | "firstName" | "middleName" | "lastName">) {
  const normalize = (value: string) =>
    value.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ");
  return new Set(
    [
      node.displayName,
      [node.firstName, node.middleName, node.lastName].filter(Boolean).join(" "),
      [node.firstName, node.lastName].filter(Boolean).join(" "),
    ]
      .filter((name): name is string => Boolean(name?.trim()))
      .map(normalize),
  );
}

function nodeNamesMatch(a: TreeNode, b: TreeNode) {
  const namesA = normalizedNodeNames(a);
  return [...normalizedNodeNames(b)].some((name) => namesA.has(name));
}

function birthDateKey(node: Pick<TreeNode, "birthDate">) {
  return node.birthDate?.toISOString().slice(0, 10) ?? null;
}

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
   * Owners are resolved from tree.ownerId, while other access comes from a
   * membership or an active full-tree share. Limited shares are only returned
   * through the generation-filtered graph overlay. Anyone without access gets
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
   * Loads a tree the caller is allowed to VIEW. Full shared access is resolved
   * here; limited shares are confined to the filtered overlay endpoints.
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

  async getAccessibleTrees(userId: string) {
    const trees = await this.treeRepository.findAccessibleTrees(userId);
    return trees.map((tree) => ({
      id: tree.id,
      name: tree.name,
      type: tree.type,
      isOwned: tree.ownerId === userId,
    }));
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
    const nodes = await this.treeRepository.findNodesByTree(treeId);
    const overlay = await this.getSharedNodeLinkOverlay(treeId, userId, nodes);
    return this.mergeSharedRootNodes(nodes, overlay.linkedRootIds, overlay.nodes);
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
    return (await this.getTreeData(treeId, userId, nodeId)).relationships;
  }

  async getTreeData(treeId: string, userId: string, nodeId?: string) {
    const { role } = await this.loadTreeWithRole(treeId, userId);
    const [nodes, relationships] = await Promise.all([
      this.treeRepository.findNodesByTree(treeId),
      this.treeRepository.findRelationshipsByTree(treeId, nodeId),
    ]);
    const overlay = await this.getSharedNodeLinkOverlay(treeId, userId, nodes, relationships);
    return {
      nodes: this.mergeSharedRootNodes(nodes, overlay.linkedRootIds, overlay.nodes),
      relationships: [
        ...relationships,
        ...overlay.relationships.filter(
          (relationship) =>
            !nodeId ||
            relationship.sourceNodeId === nodeId ||
            relationship.targetNodeId === nodeId,
        ),
      ].map(link => link.type === RelationshipType.SPOUSE && link.label === "Marriage ended by death"
        ? { ...link, label: "Widowed" } : link),
      matchCandidates: overlay.matchCandidates,
      canReviewSharedNodeMatches: canEditTree(role),
    };
  }

  private mergeSharedRootNodes(
    nodes: TreeNode[],
    linkedRootIds: Map<
      string,
      { sourceTreeId: string; sourceNodeId: string; accessLevel: SharedTreeAccessLevel }
    >,
    sharedNodes: Array<TreeNode & {
      isSharedNode: true;
      sourceTreeId: string;
      sourceNodeId: string;
      sharedAccessLevel: SharedTreeAccessLevel;
    }>,
  ) {
    return [
      ...nodes.map((node) => {
        const sharedRoot = linkedRootIds.get(node.id);
        return sharedRoot
          ? {
              ...node,
              isSharedRoot: true,
              sourceTreeId: sharedRoot.sourceTreeId,
              sourceNodeId: sharedRoot.sourceNodeId,
              sharedAccessLevel: sharedRoot.accessLevel,
            }
          : node;
      }),
      ...sharedNodes,
    ];
  }

  private async getSharedNodeLinkOverlay(
    treeId: string,
    userId: string,
    hostNodes: TreeNode[],
    hostRelationships: Relationship[] = [],
  ) {
    const invitations = await this.treeRepository.findNodeLinkInvitationsByHostTree(
      treeId,
      userId,
    );
    const decisions = await this.treeRepository.findSharedNodeMatchDecisions(
      invitations.map(({ id }) => id),
    );
    const sourceTreeIds = [...new Set(
      invitations.flatMap((invitation) =>
        invitation.sourceTreeId && invitation.sourceTree && invitation.sourceNode && invitation.linkedNode
          ? [invitation.sourceTreeId]
          : [],
      ),
    )];
    const [sourceNodes, sourceRelationships] = await Promise.all([
      this.treeRepository.findNodesByTrees(sourceTreeIds),
      this.treeRepository.findRelationshipsByTrees(sourceTreeIds),
    ]);
    const nodesByTree = new Map<string, TreeNode[]>();
    const relationshipsByTree = new Map<string, Relationship[]>();

    for (const node of sourceNodes) {
      const rows = nodesByTree.get(node.treeId) ?? [];
      rows.push(node);
      nodesByTree.set(node.treeId, rows);
    }
    for (const relationship of sourceRelationships) {
      const rows = relationshipsByTree.get(relationship.treeId) ?? [];
      rows.push(relationship);
      relationshipsByTree.set(relationship.treeId, rows);
    }

    const nodes: Array<TreeNode & {
      isSharedNode: true;
      sourceTreeId: string;
      sourceNodeId: string;
      sharedAccessLevel: SharedTreeAccessLevel;
    }> = [];
    const relationships: Array<Relationship & {
      isSharedRelationship: true;
      sourceTreeId: string;
    }> = [];
    const relationshipKeys = new Set(
      hostRelationships.map((relationship) =>
        `${relationship.type}:${relationship.sourceNodeId}:${relationship.targetNodeId}`,
      ),
    );
    const hostNodeById = new Map(hostNodes.map((node) => [node.id, node]));
    const hostNodesByName = new Map<string, TreeNode[]>();
    for (const hostNode of hostNodes) {
      if (hostNode.linkedUserId) continue;
      for (const name of normalizedNodeNames(hostNode)) {
        const sameNameNodes = hostNodesByName.get(name) ?? [];
        sameNameNodes.push(hostNode);
        hostNodesByName.set(name, sameNameNodes);
      }
    }
    const linkedRootIds = new Map<
      string,
      { sourceTreeId: string; sourceNodeId: string; accessLevel: SharedTreeAccessLevel }
    >();
    const matchCandidates: Array<{
      invitationId: string;
      sourceNodeId: string;
      sourceName: string;
      sourceBirthDate: string | null;
      sourceTreeName: string;
      targetNodeId: string;
      targetName: string;
      targetBirthDate: string | null;
    }> = [];
    const decisionsByInvitation = new Map<
      string,
      Map<string, (typeof decisions)[number]>
    >();
    for (const decision of decisions) {
      const bySourceNode = decisionsByInvitation.get(decision.invitationId) ?? new Map();
      bySourceNode.set(decision.sourceNodeId, decision);
      decisionsByInvitation.set(decision.invitationId, bySourceNode);
    }

    for (const invitation of invitations) {
      const sourceTreeId = invitation.sourceTreeId;
      const sourceNodeId = invitation.sourceNodeId;
      const linkedNode = invitation.linkedNode;
      if (!sourceTreeId || !sourceNodeId || !linkedNode || !invitation.sourceTree) continue;

      const treeNodes = nodesByTree.get(sourceTreeId) ?? [];
      const treeRelationships = relationshipsByTree.get(sourceTreeId) ?? [];
      const sourceRoot = treeNodes.find((node) => node.id === sourceNodeId);
      if (!sourceRoot) continue;
      if (!invitation.sharedAccessLevel) {
        throw new InvalidInvitationInputError("The shared access level is missing.");
      }

      let includedNodes = treeNodes;
      let includedRelationships = treeRelationships;
      if (invitation.sharedAccessLevel === SharedTreeAccessLevel.VIEWER_LIMITED) {
        if (invitation.maxGenerationDepth === null) {
          throw new InvalidInvitationInputError("The shared generation limit is missing.");
        }
        const filtered = filterByGenerationDepth(
          treeNodes,
          treeRelationships,
          sourceNodeId,
          invitation.maxGenerationDepth,
        );
        includedNodes = filtered.nodes;
        includedRelationships = filtered.relationships;
      }

      linkedRootIds.set(linkedNode.id, {
        sourceTreeId,
        sourceNodeId,
        accessLevel: invitation.sharedAccessLevel,
      });
      const sourceIds = new Set(includedNodes.map((node) => node.id));
      const usedHostTargets = new Set<string>();
      const matchedNodes = new Map<string, string>();
      const invitationDecisions = decisionsByInvitation.get(invitation.id);

      for (const sourceNode of includedNodes) {
        if (sourceNode.id === sourceNodeId || sourceNode.linkedUserId) continue;
        const decision = invitationDecisions?.get(sourceNode.id);
        if (decision?.decision === SharedNodeMatchDecision.KEPT_SEPARATE) continue;
        if (decision?.decision === SharedNodeMatchDecision.MERGED && decision.targetNodeId) {
          if (hostNodeById.has(decision.targetNodeId)) {
            matchedNodes.set(sourceNode.id, decision.targetNodeId);
            usedHostTargets.add(decision.targetNodeId);
          }
          continue;
        }

        const sourceDate = birthDateKey(sourceNode);
        const sameNameCandidateIds = new Set<string>();
        for (const name of normalizedNodeNames(sourceNode)) {
          for (const candidate of hostNodesByName.get(name) ?? []) {
            sameNameCandidateIds.add(candidate.id);
          }
        }
        const sameNameCandidates = [...sameNameCandidateIds]
          .map((id) => hostNodeById.get(id))
          .filter((hostNode): hostNode is TreeNode => {
            if (
              !hostNode ||
              hostNode.id === linkedNode.id ||
              usedHostTargets.has(hostNode.id)
            ) {
              return false;
            }
            const targetDate = birthDateKey(hostNode);
            return !sourceDate || !targetDate || sourceDate === targetDate;
          });
        const exactBirthDateCandidates = sameNameCandidates.filter(
          (hostNode) =>
            sourceDate !== null && birthDateKey(hostNode) === sourceDate,
        );

        if (
          exactBirthDateCandidates.length === 1 &&
          sameNameCandidates.length === 1
        ) {
          const target = exactBirthDateCandidates[0];
          matchedNodes.set(sourceNode.id, target.id);
          usedHostTargets.add(target.id);
          continue;
        }

        const reviewCandidates = sameNameCandidates.filter(
          (hostNode) =>
            !sourceDate ||
            !birthDateKey(hostNode) ||
            sourceDate === birthDateKey(hostNode),
        );
        for (const target of reviewCandidates) {
          matchCandidates.push({
            invitationId: invitation.id,
            sourceNodeId: sourceNode.id,
            sourceName:
              sourceNode.displayName ??
              [sourceNode.firstName, sourceNode.lastName].filter(Boolean).join(" "),
            sourceBirthDate: sourceDate,
            sourceTreeName: invitation.sourceTree.name,
            targetNodeId: target.id,
            targetName:
              target.displayName ??
              [target.firstName, target.lastName].filter(Boolean).join(" "),
            targetBirthDate: birthDateKey(target),
          });
        }
      }

      const remapNodeId = (id: string) => {
        if (id === sourceNodeId) return linkedNode.id;
        return matchedNodes.get(id) ?? `share_${invitation.id}_${id}`;
      };

      for (const node of includedNodes) {
        if (node.id === sourceNodeId || matchedNodes.has(node.id)) continue;
        nodes.push({
          ...node,
          id: remapNodeId(node.id),
          treeId,
          linkedUserId: null,
          isSharedNode: true,
          sourceTreeId,
          sourceNodeId: node.id,
          sharedAccessLevel: invitation.sharedAccessLevel,
        });
      }
      for (const relationship of includedRelationships) {
        if (
          !sourceIds.has(relationship.sourceNodeId) ||
          !sourceIds.has(relationship.targetNodeId)
        ) {
          continue;
        }
        const sourceNodeId = remapNodeId(relationship.sourceNodeId);
        const targetNodeId = remapNodeId(relationship.targetNodeId);
        const relationshipKey = `${relationship.type}:${sourceNodeId}:${targetNodeId}`;
        if (relationshipKeys.has(relationshipKey)) continue;
        relationshipKeys.add(relationshipKey);
        relationships.push({
          ...relationship,
          id: `share_${invitation.id}_${relationship.id}`,
          treeId,
          sourceNodeId,
          targetNodeId,
          isSharedRelationship: true,
          sourceTreeId,
        });
      }
    }

    return { nodes, relationships, linkedRootIds, matchCandidates };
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
    if (
      member &&
      (member.role === TreeMemberRole.OWNER ||
        member.role === TreeMemberRole.ADMIN ||
        member.role === TreeMemberRole.EDITOR)
    ) {
      return member.role;
    }
    const [sharedLevels, nodeLinkHostRoles] = await Promise.all([
      this.treeRepository.findSharedAccessLevels(tree.id, userId),
      this.treeRepository.findNodeLinkHostAccessRoles(tree.id, userId),
    ]);
    if (
      sharedLevels.includes(SharedTreeAccessLevel.EDITOR) ||
      nodeLinkHostRoles.includes(TreeMemberRole.EDITOR)
    ) {
      return TreeMemberRole.EDITOR;
    }
    if (member) return member.role;
    if (
      sharedLevels.includes(SharedTreeAccessLevel.VIEWER_FULL) ||
      nodeLinkHostRoles.includes(TreeMemberRole.VIEWER)
    ) {
      return TreeMemberRole.VIEWER;
    }
    return null;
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
    inviter: {name:string;username:string|null;email:string},
    invitationUrl?: string,
  ) {
    if (!invitation.email) {
      throw new InvalidInvitationInputError("The invitation has no recipient email address.");
    }

    try {
      await sendTreeInvitationEmail({
        email: invitation.email,
        inviterName: invitationSender(inviter),
        inviterEmail: inviter.email,
        treeName,
        role: invitation.role,
        kind: invitation.kind,
        invitationUrl: invitationUrl ?? this.getInvitationUrl(invitation.token),
        expiresAt: invitation.expiresAt,
      });
    } catch (error) {
      const info = getEmailDeliveryDiagnostics(error);
      console.error("[tree.invitation] Email delivery failed. " + JSON.stringify({
        invitationId: invitation.id, ...info,
      }));
      const saved = invitation.kind === InvitationKind.NODE_LINK
        ? "The profile link request is saved in the invitee's dashboard."
        : "The invitation is saved.";
      throw new InvitationEmailDeliveryError(invitation.id, saved + " " + deliveryAdvice(info));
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
      inviter,
      invitationUrl,
    );

    return invitation;
  }

  async inviteNodeLink(
    treeId: string,
    invitedById: string,
    data: ReturnType<typeof inviteNodeLinkSchema.parse>,
  ) {
    const { tree, inviter } = await this.getTreeForInvitation(treeId, invitedById);
    if (tree.type !== TreeType.FAMILY) {
      throw new InvalidInvitationInputError("People can only be linked in a family tree.");
    }
    if (tree.isArchived) {
      throw new InvalidInvitationInputError("People cannot be linked in an archived tree.");
    }

    const anchor = await this.treeRepository.findNodeById(treeId, data.connectedNodeId);
    if (!anchor) throw new TreeNodeNotFoundError();

    const emailInput = data.email?.trim().toLowerCase();
    const invitee = data.invitedUserId
      ? await this.treeRepository.findUserById(data.invitedUserId)
      : emailInput
        ? await this.treeRepository.findUserByEmail(emailInput)
        : null;

    if (!invitee) throw new UserNotFoundError();
    if (invitee.id === invitedById) throw new CannotInviteSelfError();

    if (await this.treeRepository.findNodeByLinkedUser(treeId, invitee.id)) {
      throw new NodeAlreadyLinkedError();
    }

    const sourceTree = await this.treeRepository.findOwnedFamilyTree(invitee.id);
    const sourceNode = sourceTree
      ? await this.treeRepository.findNodeByLinkedUser(sourceTree.id, invitee.id)
      : null;
    if (!sourceTree || !sourceNode) {
      throw new InvalidInvitationInputError(
        "The invited person needs a family tree with their profile node before you can link them.",
      );
    }

    const now = new Date();
    const pendingInvitation = await this.treeRepository.findPendingNodeLinkInvitation(
      treeId,
      invitee.id,
    );
    if (pendingInvitation) {
      throw new InvitationAlreadyPendingError(pendingInvitation.id);
    }

    const relationship = buildRelationshipPayload({
      relation: data.relation,
      subOption: data.subOption,
      connectedId: data.connectedNodeId,
      newId: "linked-person",
    });
    if (!relationship) {
      throw new InvalidInvitationInputError("Choose a valid relationship.");
    }

    const token = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const email = invitee.email.trim().toLowerCase();
    const invitation = await this.treeRepository.createInvitation(treeId, invitedById, {
      email,
      invitedUserId: invitee.id,
      role: data.role === "EDITOR" ? TreeMemberRole.EDITOR : TreeMemberRole.VIEWER,
      token,
      expiresAt,
      kind: InvitationKind.NODE_LINK,
      connectedNodeId: data.connectedNodeId,
      connectionRelation: data.relation,
      connectionSubOption: data.subOption,
      sourceTreeId: sourceTree.id,
      sourceNodeId: sourceNode.id,
    });

    await this.sendContributorInvitationEmail(
      invitation,
      tree.name,
      inviter,
    );

    return invitation;
  }

  async getPendingInvitationsForUser(userId: string, email: string) {
    const invitations = await this.treeRepository.findPendingInvitationsForUser(
      userId,
      email,
      new Date(),
    );

    return invitations.map((invitation) => ({
      id: invitation.id,
      token: invitation.token,
      kind: invitation.kind,
      treeName: invitation.tree.name,
      invitedByName: invitation.invitedBy.name ?? "FamilyScript member",
      connectedNodeName: invitation.connectedNode
        ? invitation.connectedNode.displayName ??
          [invitation.connectedNode.firstName, invitation.connectedNode.lastName]
            .filter(Boolean)
            .join(" ")
        : null,
      connectionRelation: invitation.connectionRelation,
      connectionSubOption: invitation.connectionSubOption,
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
    }));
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
    if (invitation.kind !== InvitationKind.TREE_MEMBER) {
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
      inviter,
      invitationUrl,
    );

    return invitation;
  }

  async resendNodeLinkInvitation(
    treeId: string,
    invitationId: string,
    requestedById: string,
  ) {
    const { tree, inviter } = await this.getTreeForInvitation(treeId, requestedById);
    const invitation = await this.treeRepository.findInvitationById(treeId, invitationId);
    if (!invitation || invitation.kind !== InvitationKind.NODE_LINK) {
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
    await this.sendContributorInvitationEmail(
      invitation,
      tree.name,
      inviter,
      this.getInvitationUrl(invitation.token),
    );
    return invitation;
  }
 
  /**
   * Accepts an invitation, turning it into a TreeMember for the
   * accepting user.
   */
  async acceptInvitation(token: string, userId: string, consent?: unknown) {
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

    if (invitation.kind === InvitationKind.NODE_LINK) {
      return this.acceptNodeLinkInvitation(invitation, user, consent);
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

  private assertInvitationRecipient(
    invitation: { invitedUserId: string | null; email: string | null },
    userId: string,
    email: string,
  ) {
    if (
      (invitation.invitedUserId && invitation.invitedUserId !== userId) ||
      (!invitation.invitedUserId &&
        (!invitation.email || invitation.email.trim().toLowerCase() !== email.trim().toLowerCase()))
    ) {
      throw new InvitationRecipientMismatchError();
    }
  }

  private async acceptNodeLinkInvitation(
    invitation: Invitation,
    user: { id: string; email: string; name: string },
    consentInput: unknown,
  ) {
    const consent = acceptNodeLinkInvitationSchema.parse(consentInput);
    const profileNameParts = user.name.trim().split(/\s+/);
    const profileName = profileNameParts.join(" ");
    if (
      profileName.length === 0 ||
      profileName.length > 255 ||
      profileNameParts[0].length > 100 ||
      profileNameParts.slice(1).join(" ").length > 100
    ) {
      throw new InvalidInvitationInputError(
        "Shorten your profile name before approving this link request.",
      );
    }
    if (
      !invitation.connectedNodeId ||
      !invitation.connectionRelation ||
      !invitation.sourceTreeId ||
      !invitation.sourceNodeId
    ) {
      throw new InvalidInvitationInputError("This profile link request is incomplete.");
    }

    const [hostTree, sourceTree] = await Promise.all([
      this.treeRepository.findById(invitation.treeId),
      this.treeRepository.findById(invitation.sourceTreeId),
    ]);
    if (
      !hostTree ||
      hostTree.deletedAt ||
      hostTree.isArchived ||
      hostTree.type !== TreeType.FAMILY
    ) {
      throw new TreeNotFoundError();
    }
    if (
      !sourceTree ||
      sourceTree.ownerId !== user.id ||
      sourceTree.deletedAt ||
      sourceTree.isArchived ||
      sourceTree.type !== TreeType.FAMILY
    ) {
      throw new InvalidInvitationInputError("Your family tree is not available to share.");
    }

    if (
      !["parent", "partner", "sibling"].includes(invitation.connectionRelation) ||
      (invitation.connectionRelation === "parent" &&
        !["parent", "child"].includes(invitation.connectionSubOption ?? "")) ||
      (invitation.connectionRelation === "partner" &&
        !["married", "partnered", "former"].includes(invitation.connectionSubOption ?? "")) ||
      (invitation.connectionRelation === "sibling" &&
        invitation.connectionSubOption !== null)
    ) {
      throw new InvalidInvitationInputError("This profile link request has an invalid relationship.");
    }

    const relationship = buildRelationshipPayload({
      relation: invitation.connectionRelation as "parent" | "partner" | "sibling",
      subOption: invitation.connectionSubOption,
      connectedId: invitation.connectedNodeId,
      newId: "linked-person",
    });
    if (!relationship) {
      throw new InvalidInvitationInputError("This profile link request has an invalid relationship.");
    }

    const audience = await this.treeRepository.findInvitationAudience(hostTree.id);
    if (!audience) throw new TreeNotFoundError();

    const eligibleRecipientIds = new Set([
      audience.ownerId,
      ...audience.members.map((member) => member.id),
    ]);
    eligibleRecipientIds.delete(user.id);

    let recipientIds: string[];
    switch (consent.audience) {
      case "REQUESTER":
        recipientIds = [invitation.invitedById];
        break;
      case "SELECTED":
        recipientIds = [...new Set(consent.recipientIds)];
        break;
      case "CURRENT_MEMBERS":
        recipientIds = [...eligibleRecipientIds];
        break;
    }

    if (
      recipientIds.length === 0 ||
      recipientIds.some((recipientId) => !eligibleRecipientIds.has(recipientId))
    ) {
      throw new InvalidInvitationInputError(
        "Choose recipients who currently belong to the inviting tree.",
      );
    }

    const accepted = await this.treeRepository.acceptNodeLinkInvitationTransaction({
      invitationId: invitation.id,
      hostTreeId: hostTree.id,
      connectedNodeId: invitation.connectedNodeId,
      sourceTreeId: sourceTree.id,
      sourceNodeId: invitation.sourceNodeId,
      inviterId: invitation.invitedById,
      userId: user.id,
      email: user.email,
      profileName,
      relationship: {
        sourceNodeId: relationship.sourceNodeId,
        targetNodeId: relationship.targetNodeId,
        type: relationship.type as RelationshipType,
        ...(relationship.status === "ENDED" ? { status: RelationshipStatus.ENDED } : {}),
      },
      accessLevel: consent.accessLevel as SharedTreeAccessLevel,
      maxGenerationDepth:
        consent.accessLevel === "VIEWER_LIMITED" ? consent.maxGenerationDepth! : null,
      audience: consent.audience as SharedTreeAudience,
      recipientIds,
      now: new Date(),
    });

    if (!accepted) {
      const current = await this.treeRepository.findInvitationByToken(invitation.token);
      if (!current) throw new InvitationNotFoundError();
      if (current.status !== InvitationStatus.PENDING) {
        throw new InvitationAlreadyProcessedError(current.status);
      }
      if (current.expiresAt <= new Date()) throw new InvitationExpiredError();
      throw new InvitationRecipientMismatchError();
    }

    return { treeId: hostTree.id, linkedNodeId: accepted.linkedNodeId };
  }

  async getInvitationDetails(token: string, userId: string) {
    const invitation = await this.treeRepository.findInvitationDetailsByToken(token);
    if (!invitation) throw new InvitationNotFoundError();

    const user = await this.treeRepository.findUserById(userId);
    if (!user) throw new UserNotFoundError();

    this.assertInvitationRecipient(invitation, user.id, user.email);
    if (invitation.status !== InvitationStatus.PENDING) {
      throw new InvitationAlreadyProcessedError(invitation.status);
    }
    if (invitation.expiresAt <= new Date()) {
      await this.treeRepository.updateInvitationStatus(invitation.id, {
        status: InvitationStatus.EXPIRED,
      });
      throw new InvitationExpiredError();
    }

    const audience = await this.treeRepository.findInvitationAudience(invitation.treeId);

    return {
      id: invitation.id,
      kind: invitation.kind,
      treeId: invitation.tree.id,
      treeName: invitation.tree.name,
      invitedByName: invitation.invitedBy.name,
      connectedNodeName: invitation.connectedNode
        ? invitation.connectedNode.displayName ??
          [invitation.connectedNode.firstName, invitation.connectedNode.lastName]
            .filter(Boolean)
            .join(" ")
        : null,
      connectionRelation: invitation.connectionRelation,
      connectionSubOption: invitation.connectionSubOption,
      profileName: user.name,
      grantedRole: invitation.role,
      members: audience
        ? [
            {
              id: audience.ownerId,
              name:
                audience.members.find((member) => member.id === audience.ownerId)?.name ??
                "Tree owner",
            },
            ...audience.members
              .filter(
                (member) => member.id !== audience.ownerId && member.id !== userId,
              )
              .map(({ id, name }) => ({ id, name })),
          ].filter((member) => member.id !== userId)
        : [],
      expiresAt: invitation.expiresAt,
    };
  }

  async reviewSharedNodeMatch(
    treeId: string,
    userId: string,
    input: { invitationId: string; sourceNodeId: string; targetNodeId: string | null },
  ) {
    const { role } = await this.loadTreeWithRole(treeId, userId);
    if (!canEditTree(role)) {
      throw new InsufficientPermissionsError("review shared relative matches");
    }

    const invitation = await this.treeRepository.findNodeLinkInvitationForMatch(
      treeId,
      userId,
      input.invitationId,
    );
    if (!invitation?.sourceTreeId) throw new InvitationNotFoundError();

    const sourceNode = await this.treeRepository.findNodeById(
      invitation.sourceTreeId,
      input.sourceNodeId,
    );
    if (!sourceNode || sourceNode.id === invitation.sourceNodeId) {
      throw new InvalidInvitationInputError("Choose a shared relative, not the linked person.");
    }

    if (input.targetNodeId) {
      const targetNode = await this.treeRepository.findNodeById(treeId, input.targetNodeId);
      if (
        !targetNode ||
        targetNode.linkedUserId ||
        sourceNode.linkedUserId ||
        !nodeNamesMatch(sourceNode, targetNode) ||
        (birthDateKey(sourceNode) &&
          birthDateKey(targetNode) &&
          birthDateKey(sourceNode) !== birthDateKey(targetNode))
      ) {
        throw new InvalidInvitationInputError(
          "Only same-name relatives with matching or missing birthdates can be merged.",
        );
      }
    }

    return this.treeRepository.upsertSharedNodeMatch({
      invitationId: invitation.id,
      sourceNodeId: sourceNode.id,
      targetNodeId: input.targetNodeId,
      decision: input.targetNodeId
        ? SharedNodeMatchDecision.MERGED
        : SharedNodeMatchDecision.KEPT_SEPARATE,
      reviewedById: userId,
    });
  }

  async declineInvitation(token: string, userId: string) {
    const invitation = await this.treeRepository.findInvitationByToken(token);
    if (!invitation) throw new InvitationNotFoundError();

    const user = await this.treeRepository.findUserById(userId);
    if (!user) throw new UserNotFoundError();
    this.assertInvitationRecipient(invitation, user.id, user.email);

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new InvitationAlreadyProcessedError(invitation.status);
    }
    if (invitation.expiresAt <= new Date()) {
      await this.treeRepository.updateInvitationStatus(invitation.id, {
        status: InvitationStatus.EXPIRED,
      });
      throw new InvitationExpiredError();
    }

    return this.treeRepository.updateInvitationStatus(invitation.id, {
      status: InvitationStatus.REJECTED,
    });
  }

  async revokeNodeLink(
    sourceTreeId: string,
    invitationId: string,
    requestedById: string,
  ) {
    const sourceTree = await this.treeRepository.findById(sourceTreeId);
    if (
      !sourceTree ||
      sourceTree.ownerId !== requestedById ||
      sourceTree.type !== TreeType.FAMILY
    ) {
      throw new TreeAccessDeniedError();
    }

    const invitation = await this.treeRepository.findNodeLinkInvitationForRevoke(
      invitationId,
      sourceTreeId,
    );
    if (!invitation) throw new InvitationNotFoundError();

    return this.treeRepository.revokeNodeLinkInvitation(invitation.id, new Date());
  }

  async revokeNodeLinkHostAccess(
    treeId: string,
    invitationId: string,
    requestedById: string,
  ) {
    await this.requireRole(
      treeId,
      requestedById,
      canManageMembers,
      "revoke access to this tree",
    );
    const invitation = await this.treeRepository.findNodeLinkInvitationForHostRevoke(
      invitationId,
      treeId,
    );
    if (!invitation) throw new InvitationNotFoundError();

    return this.treeRepository.revokeNodeLinkHostAccess(invitation.id, new Date());
  }

  async getNodeLinkShares(sourceTreeId: string, requestedById: string) {
    const { tree, role } = await this.loadTreeWithRole(sourceTreeId, requestedById);
    const canManage = tree.ownerId === requestedById && tree.type === TreeType.FAMILY;
    const canManageHostAccess = canManageMembers(role);
    const [invitations, hostInvitations, pendingInvitations] = await Promise.all([
      canManage ? this.treeRepository.listNodeLinkSharesForSourceTree(sourceTreeId) : [],
      canManageHostAccess ? this.treeRepository.findNodeLinkHostShares(sourceTreeId) : [],
      canManageHostAccess
        ? this.treeRepository.listPendingNodeLinkInvitations(
            sourceTreeId,
            requestedById,
            new Date(),
          )
        : [],
    ]);
    return {
      canManage,
      shares: invitations.map((invitation) => ({
        id: invitation.id,
        treeId: invitation.tree.id,
        treeName: invitation.tree.name,
        accessLevel: invitation.sharedAccessLevel,
        maxGenerationDepth: invitation.maxGenerationDepth,
        recipients: invitation.sharedRecipients.map(({ user }) => ({
          id: user.id,
          name: user.name,
        })),
        linkedPersonName:
          invitation.linkedNode?.displayName ??
          [invitation.linkedNode?.firstName, invitation.linkedNode?.lastName]
            .filter(Boolean)
            .join(" "),
      })),
      canManageHostAccess,
      hostAccessShares: hostInvitations.map((invitation) => ({
        id: invitation.id,
        invitedUserName: invitation.invitedUser?.name ?? "Family member",
        linkedPersonName:
          invitation.linkedNode?.displayName ??
          [invitation.linkedNode?.firstName, invitation.linkedNode?.lastName]
            .filter(Boolean)
            .join(" "),
        role: invitation.role,
      })),
      pendingInvitations: pendingInvitations.map((invitation) => ({
        id: invitation.id,
        invitedUserName: invitation.invitedUser?.name ?? "Invitee",
        connectedNodeName:
          invitation.connectedNode?.displayName ??
          [invitation.connectedNode?.firstName, invitation.connectedNode?.lastName]
            .filter(Boolean)
            .join(" "),
        relation: invitation.connectionRelation,
        expiresAt: invitation.expiresAt,
      })),
    };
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
