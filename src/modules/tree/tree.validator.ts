import { Gender } from "@prisma/client";
import { z } from "zod";
import { TreeType, TreeVisibility, TreeMemberRole } from "@prisma/client";
import { RelationshipType, RelationshipStatus, ParentRelationshipKind } from "@prisma/client";

import {
  TREE_NAME_MIN_LENGTH,
  TREE_NAME_MAX_LENGTH,
  TREE_DESCRIPTION_MAX_LENGTH,
} from "./tree.constants";

/**
 * Create Tree
 */
export const createTreeSchema = z.object({
  name: z
    .string()
    .trim()
    .min(TREE_NAME_MIN_LENGTH, `Tree name must be at least ${TREE_NAME_MIN_LENGTH} characters.`)
    .max(TREE_NAME_MAX_LENGTH, `Tree name cannot exceed ${TREE_NAME_MAX_LENGTH} characters.`),

  description: z
    .string()
    .trim()
    .max(
      TREE_DESCRIPTION_MAX_LENGTH,
      `Description cannot exceed ${TREE_DESCRIPTION_MAX_LENGTH} characters.`
    )
    .optional(),

  type: z.nativeEnum(TreeType).optional(),

  visibility: z.nativeEnum(TreeVisibility).optional(),

  coverImageUrl: z.string().url().optional(),

  defaultLanguage: z.string().trim().min(2).max(10).optional(),
});

/**
 * Update Tree
 */
export const updateTreeSchema = createTreeSchema
  .partial()
  .extend({
    isArchived: z.boolean().optional(),
  });

/**
 * Invite Member
 */
export const inviteMemberSchema = z.object({
  email: z.email().trim(),

  role: z.nativeEnum(TreeMemberRole),
});

/**
 * Update Member Role
 */
export const updateMemberRoleSchema = z.object({
  role: z.nativeEnum(TreeMemberRole),
});

/**
 * Tree ID Param
 */
export const treeIdSchema = z.object({
  treeId: z.cuid(),
});

export const updateTreeLayoutSchema = z
  .record(z.string().min(1).max(128), z.number().finite())
  .refine((offsets) => Object.keys(offsets).length <= 5000, "Too many layout offsets.");

/**
 * Pagination Query
 */
export const treePaginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),

  limit: z.coerce.number().int().positive().max(100).default(10),
});

/**
 * Search Query
 */
export const treeSearchSchema = z.object({
  search: z.string().trim().optional(),
});

/**
 * Combined Query Schema
 */
export const treeQuerySchema = treePaginationSchema.merge(treeSearchSchema);

/**
 * Export inferred types
 */
export type CreateTreeSchema = z.infer<typeof createTreeSchema>;
export type UpdateTreeSchema = z.infer<typeof updateTreeSchema>;
export type InviteMemberSchema = z.infer<typeof inviteMemberSchema>;
export type UpdateMemberRoleSchema = z.infer<typeof updateMemberRoleSchema>;
export type TreeQuerySchema = z.infer<typeof treeQuerySchema>;

const treeNodeFields = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, "First name is required.")
    .max(100, "First name cannot exceed 100 characters."),
 
  lastName: z.string().trim().max(100, "Last name cannot exceed 100 characters.").optional(),
 
  middleName: z.string().trim().max(100).optional(),
  maidenName: z.string().trim().max(100).optional(),
  displayName: z.string().trim().max(255).optional(),
  nickname: z.string().trim().max(100).optional(),
 
  gender: z.nativeEnum(Gender).optional(),
 
  birthDate: z.preprocess((value) => value === null ? null : value, z.coerce.date().nullable()).optional(),
  birthPlace: z.string().trim().max(255).optional(),
  deathDate: z.preprocess((value) => value === null ? null : value, z.coerce.date().nullable()).optional(),
  deathPlace: z.string().trim().max(255).optional(),
  isLiving: z.boolean().optional(),
 
  bio: z.string().trim().optional(),
  avatarUrl: z.string().url().optional(),
  occupation: z.string().trim().max(255).optional(),
  bloodGroup: z.string().trim().max(10).optional(),
 
});

/**
 * Create Tree Node
 *
 * linkedUserId is deliberately NOT accepted from the client: the server sets
 * it. `isSelf` means "this person is me" and links the node to the signed-in
 * user. Unknown keys (including a stale linkedUserId) are stripped by Zod.
 */
export const createTreeNodeSchema = treeNodeFields.extend({
  birthDate: z.coerce.date().optional(),
  deathDate: z.coerce.date().optional(),
  isSelf: z.boolean().optional(),
});
 
/**
 * Update Tree Node
 */
export const updateTreeNodeSchema = treeNodeFields.partial();
 
/**
 * Node ID Param
 */
export const nodeIdSchema = z.object({
  nodeId: z.cuid(),
});
 
/**
 * Export inferred types (add alongside your existing type exports)
 */
export type CreateTreeNodeSchema = z.infer<typeof createTreeNodeSchema>;
export type UpdateTreeNodeSchema = z.infer<typeof updateTreeNodeSchema>;

/**
 * Create Relationship
 */
export const createRelationshipSchema = z.object({
  sourceNodeId: z.cuid(),
  targetNodeId: z.cuid(),
 
  type: z.nativeEnum(RelationshipType),
 
  // Only meaningful when type = PARENT
  parentKind: z.nativeEnum(ParentRelationshipKind).optional(),
 
  status: z.nativeEnum(RelationshipStatus).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
 
  notes: z.string().trim().max(1000).optional(),

  siblingParents: z.array(z.object({
    id: z.cuid(), role: z.enum(["Mother", "Father"]), shared: z.boolean(),
  })).max(2).optional(),
  label: z.string().trim().min(1, "Label cannot be empty.").max(100, "Label cannot exceed 100 characters.").optional(),
})
  .refine((data) => data.sourceNodeId !== data.targetNodeId, {
    message: "A node cannot have a relationship with itself.",
    path: ["targetNodeId"],
  })
  .refine((data) => data.type !== RelationshipType.OTHER || !!data.label, {
    message: "A label is required for an OTHER relationship.",
    path: ["label"],
  })
  .refine(data => !data.parentKind || data.type === "PARENT", "Only parents can have a parent kind.")
  .refine(data => !data.siblingParents || data.type === "SIBLING", "Parent selections require a sibling.")
  .refine(({type,label}) => {
    if (!label || type === "OTHER") return true;
    const labels: Partial<Record<RelationshipType, string[]>> = {
      PARENT: ["Mother", "Father"],
      SIBLING: ["Full sibling", "Half-sibling", "Stepsibling", "Adoptive sibling"],
      SPOUSE: ["Married", "Divorced", "Separated", "Widowed", "Marriage ended by death"],
      PARTNER: ["Partnered", "Engaged", "Former partner"],
    };
    return labels[type]?.includes(label) ?? false;
  }, "Invalid relationship label.");

export const updateRelationshipSchema = z.object({
  connection: createRelationshipSchema.transform(({ sourceNodeId, targetNodeId, type, parentKind, label }) =>
    ({ sourceNodeId, targetNodeId, type, parentKind, label })
  ).optional(),
  status: z.nativeEnum(RelationshipStatus).optional(),
  startDate: z.coerce.date().nullable().optional(),
  endDate: z.coerce.date().nullable().optional(),
  notes: z.string().trim().max(1000).optional(),
  // Only applied to OTHER relationships (the service rejects it otherwise).
  label: z.string().trim().min(1).max(100).optional(),
});
 
/**
 * Relationship ID Param
 */
export const relationshipIdSchema = z.object({
  relationshipId: z.cuid(),
});
 
/**
 * Query Relationships (optionally filter by a specific node)
 */
export const relationshipQuerySchema = z.object({
  nodeId: z.cuid().optional(),
});
 
/**
 * Export inferred types (add alongside your existing type exports)
 */
export type CreateRelationshipSchema = z.infer<typeof createRelationshipSchema>;
export type UpdateRelationshipSchema = z.infer<typeof updateRelationshipSchema>;
export type RelationshipQuerySchema = z.infer<typeof relationshipQuerySchema>;

/**
 * Update Family Profile
 * All fields optional — this is an upsert, so a user can fill in
 * whichever fields they know, whenever they know them.
 */
export const updateFamilyProfileSchema = z.object({
  occupation: z.string().trim().max(255).optional(),
  bloodGroup: z.string().trim().max(10).optional(),
  currentLocation: z.string().trim().max(255).optional(),
  nativePlace: z.string().trim().max(255).optional(),
  marriageDate: z.preprocess((value) => value === null ? null : value, z.coerce.date().nullable()).optional(),
  hereditaryDisorders: z.array(z.string().trim().max(100)).optional(),
});
 
export type UpdateFamilyProfileSchema = z.infer<typeof updateFamilyProfileSchema>;

/**
 * Update Organization Profile
 */
export const updateOrganizationProfileSchema = z.object({
  designation: z.string().trim().max(255).optional(),
  joiningDate: z.coerce.date().optional(),
  retirementDate: z.coerce.date().optional(),
  accolades: z.array(z.string().trim().max(100)).optional(),
});

/**
 * Update Tribe Profile
 */
export const updateTribeProfileSchema = z.object({
  interests: z.array(z.string().trim().max(100)).optional(),
  friendshipDate: z.coerce.date().optional(),
});

export type UpdateOrganizationProfileSchema = z.infer<typeof updateOrganizationProfileSchema>;
export type UpdateTribeProfileSchema = z.infer<typeof updateTribeProfileSchema>;

/**
 * Invite Contributor
 */
// App user IDs may be legacy CUIDs or IDs originating from Neon Auth.
const appUserIdSchema = z.string().min(1).max(255);

export const inviteContributorSchema = z.object({
  email: z.email().trim().optional(),
  invitedUserId: z.union([z.cuid(), z.uuid()]).optional(),
  role: z
    .nativeEnum(TreeMemberRole)
    .refine((role) => role !== TreeMemberRole.OWNER, "You cannot invite someone as the tree owner.")
    .optional(),
})
  .strict()
  .refine(
    ({ email, invitedUserId }) => Boolean(email) !== Boolean(invitedUserId),
    "Provide either an email address or an existing FamilyScript user.",
  );

export const inviteNodeLinkSchema = z
  .object({
    email: z.email().trim().optional(),
    invitedUserId: appUserIdSchema.optional(),
    connectedNodeId: z.cuid(),
    relation: z.enum(["parent", "partner", "sibling"]),
    subOption: z.string().nullable(),
    role: z.enum(["VIEWER", "EDITOR"]).default("VIEWER"),
  })
  .strict()
  .refine(
    ({ email, invitedUserId }) => Boolean(email) !== Boolean(invitedUserId),
    "Provide either an email address or an existing FamilyScript user.",
  )
  .superRefine(({ relation, subOption }, ctx) => {
    const valid =
      (relation === "parent" && (subOption === "parent" || subOption === "child")) ||
      (relation === "partner" &&
        (subOption === "married" || subOption === "partnered" || subOption === "former")) ||
      (relation === "sibling" && subOption === null);

    if (!valid) {
      ctx.addIssue({
        code: "custom",
        message: "Choose a valid relationship.",
        path: ["subOption"],
      });
    }
  });

export const sharedNodeMatchDecisionSchema = z
  .object({
    invitationId: z.cuid(),
    sourceNodeId: z.cuid(),
    targetNodeId: z.cuid().nullable(),
  })
  .strict();

export const acceptNodeLinkInvitationSchema = z
  .object({
    accessLevel: z.enum(["VIEWER_FULL", "VIEWER_LIMITED", "EDITOR"]),
    audience: z.enum(["REQUESTER", "SELECTED", "CURRENT_MEMBERS"]),
    maxGenerationDepth: z.number().int().min(0).max(10).optional(),
    recipientIds: z.array(appUserIdSchema).max(500).default([]),
  })
  .superRefine(({ accessLevel, audience, maxGenerationDepth, recipientIds }, ctx) => {
    if (accessLevel === "VIEWER_LIMITED" && maxGenerationDepth === undefined) {
      ctx.addIssue({
        code: "custom",
        message: "Choose the maximum generation depth.",
        path: ["maxGenerationDepth"],
      });
    }
    if (audience === "SELECTED" && recipientIds.length === 0) {
      ctx.addIssue({
        code: "custom",
        message: "Choose at least one recipient.",
        path: ["recipientIds"],
      });
    }
  });
 
/**
 * Accept Invitation — token comes from the URL, not the body
 */
export const invitationTokenSchema = z.object({
  token: z.uuid(),
});
 
export const invitationIdSchema = z.object({
  invitationId: z.cuid(),
});

/**
 * Update Contributor Role
 */
export const updateContributorRoleSchema = z.object({
  role: z.nativeEnum(TreeMemberRole),
});
 
/**
 * Contributor userId Param
 */
export const contributorUserIdSchema = z.object({
  userId: z.string().min(1),
});
 
export type InviteContributorSchema = z.infer<typeof inviteContributorSchema>;
export type UpdateContributorRoleSchema = z.infer<typeof updateContributorRoleSchema>;
 
/**
 * Timeline query params
 */
export const timelineQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type TimelineQuerySchema = z.infer<typeof timelineQuerySchema>;

export interface GraphNode {
  id: string;
  label: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: string;
  label?: string;
  derived?: boolean;
}

export interface TreeAnalytics {
  memberCount: number;
  relationshipCount: number;
  contributorCount: number;
  storiesGenerated: number;
  booksPublished: number;
}
