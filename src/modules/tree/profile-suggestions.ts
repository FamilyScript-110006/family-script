import { Gender, Prisma, TreeType } from "@prisma/client";
import { z } from "zod";

export const profileSuggestionFields = [
  "fullName",
  "firstName",
  "middleName",
  "lastName",
  "maidenName",
  "displayName",
  "nickname",
  "gender",
  "birthDate",
  "birthPlace",
  "deathDate",
  "deathPlace",
  "isLiving",
  "bio",
  "avatarUrl",
  "occupation",
  "bloodGroup",
  "familyProfile.occupation",
  "familyProfile.currentLocation",
  "familyProfile.nativePlace",
  "familyProfile.marriageDate",
  "familyProfile.hereditaryDisorders",
] as const;

export type ProfileSuggestionField = (typeof profileSuggestionFields)[number];

export function isProfileSuggestionField(field: string): field is ProfileSuggestionField {
  return profileSuggestionFields.includes(field as ProfileSuggestionField);
}

export const profileSuggestionsBodySchema = z.object({
  suggestions: z
    .array(z.object({
      field: z.enum(profileSuggestionFields),
      value: z.unknown().refine((value) => value !== undefined, "A value is required."),
    }))
    .min(1)
    .max(30)
    .refine(
      (suggestions) => new Set(suggestions.map(({ field }) => field)).size === suggestions.length,
      "Each field can only be suggested once per submission.",
    ),
});

const nullableText = (max: number) => z.string().trim().max(max).nullable();

export function parseProfileSuggestionValue(field: ProfileSuggestionField, value: unknown) {
  switch (field) {
    case "fullName":
      return z.string().trim().min(1).max(255).parse(value);
    case "firstName":
      return z.string().trim().min(1).max(100).parse(value);
    case "middleName":
    case "lastName":
    case "maidenName":
      return nullableText(100).parse(value);
    case "displayName":
      return nullableText(255).parse(value);
    case "nickname":
      return nullableText(100).parse(value);
    case "gender":
      return z.nativeEnum(Gender).parse(value);
    case "birthDate":
    case "deathDate":
    case "familyProfile.marriageDate": {
      const parsed = z.union([z.coerce.date(), z.null()]).parse(value);
      return parsed?.toISOString() ?? null;
    }
    case "birthPlace":
    case "deathPlace":
    case "occupation":
    case "familyProfile.occupation":
    case "familyProfile.currentLocation":
    case "familyProfile.nativePlace":
      return nullableText(255).parse(value);
    case "isLiving":
      return z.boolean().parse(value);
    case "bio":
      return nullableText(10000).parse(value);
    case "avatarUrl":
      return z.string().url().nullable().parse(value);
    case "bloodGroup":
      return nullableText(10).parse(value);
    case "familyProfile.hereditaryDisorders":
      return z.array(z.string().trim().min(1).max(100)).max(100).parse(value);
  }
}

export function storeProfileSuggestionValue(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify({ value })) as Prisma.InputJsonValue;
}

export function readProfileSuggestionValue(value: Prisma.JsonValue): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value) || !("value" in value)) {
    throw new Error("Stored profile suggestion value is invalid.");
  }
  return value.value;
}

export async function getCurrentProfileSuggestionValue(
  tx: Prisma.TransactionClient,
  treeId: string,
  nodeId: string,
  field: ProfileSuggestionField,
) {
  const node = await tx.treeNode.findFirst({
    where: { id: nodeId, treeId },
    select: {
      firstName: true,
      middleName: true,
      lastName: true,
      maidenName: true,
      displayName: true,
      nickname: true,
      gender: true,
      birthDate: true,
      birthPlace: true,
      deathDate: true,
      deathPlace: true,
      isLiving: true,
      bio: true,
      avatarUrl: true,
      occupation: true,
      bloodGroup: true,
    },
  });
  if (!node) throw new Error("Tree node not found.");

  if (field.startsWith("familyProfile.")) {
    const profile = await tx.familyProfile.findUnique({ where: { nodeId } });
    const profileField = field.slice("familyProfile.".length);
    if (!profile) {
      if (profileField === "hereditaryDisorders") return [];
      return null;
    }
    if (profileField === "occupation") return profile.occupation;
    if (profileField === "currentLocation") return profile.currentLocation;
    if (profileField === "nativePlace") return profile.nativePlace;
    if (profileField === "marriageDate") return profile.marriageDate;
    if (profileField === "hereditaryDisorders") return profile.hereditaryDisorders;
  }

  switch (field) {
    case "fullName":
      return node.displayName || [node.firstName, node.middleName, node.lastName].filter(Boolean).join(" ");
    case "firstName": return node.firstName;
    case "middleName": return node.middleName;
    case "lastName": return node.lastName;
    case "maidenName": return node.maidenName;
    case "displayName": return node.displayName;
    case "nickname": return node.nickname;
    case "gender": return node.gender;
    case "birthDate": return node.birthDate;
    case "birthPlace": return node.birthPlace;
    case "deathDate": return node.deathDate;
    case "deathPlace": return node.deathPlace;
    case "isLiving": return node.isLiving;
    case "bio": return node.bio;
    case "avatarUrl": return node.avatarUrl;
    case "occupation": return node.occupation;
    case "bloodGroup": return node.bloodGroup;
    default: return null;
  }
}

export async function applyProfileSuggestion(
  tx: Prisma.TransactionClient,
  treeId: string,
  nodeId: string,
  treeType: TreeType,
  field: ProfileSuggestionField,
  rawValue: unknown,
) {
  const value = parseProfileSuggestionValue(field, rawValue);
  if (field.startsWith("familyProfile.") && treeType !== TreeType.FAMILY) {
    throw new Error("Family profile suggestions can only be applied to family trees.");
  }

  if (field === "fullName") {
    const parts = (value as string).trim().split(/\s+/);
    const firstName = parts.shift()!;
    const lastName = parts.length > 1 ? parts.pop()! : "";
    await tx.treeNode.update({
      where: { id: nodeId },
      data: { firstName, middleName: parts.join(" "), lastName, displayName: value as string },
    });
    return;
  }

  if (field.startsWith("familyProfile.")) {
    const profileField = field.slice("familyProfile.".length);
    const profileValue = profileField === "marriageDate" && value
      ? new Date(value as string)
      : value;
    await tx.familyProfile.upsert({
      where: { nodeId },
      create: { nodeId, [profileField]: profileValue },
      update: { [profileField]: profileValue },
    });
    return;
  }

  const nodeField = field as Exclude<ProfileSuggestionField,
    | "fullName"
    | `familyProfile.${string}`
  >;
  const nodeValue = nodeField === "birthDate" || nodeField === "deathDate"
    ? value ? new Date(value as string) : null
    : value;
  await tx.treeNode.update({ where: { id: nodeId }, data: { [nodeField]: nodeValue } });

  if (field === "bloodGroup" && treeType === TreeType.FAMILY) {
    await tx.familyProfile.upsert({
      where: { nodeId },
      create: { nodeId, bloodGroup: value as string | null },
      update: { bloodGroup: value as string | null },
    });
  }
}
