import { z } from "zod";
import { Prisma } from "@prisma/client";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { errorResponse, successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { usernamePattern } from "@/lib/username";

const usernameSchema = z.string().trim()
  .regex(usernamePattern, "Use 3–30 letters, numbers, dots, underscores or hyphens.")
  .toLowerCase();

async function isUsernameAvailable(username: string, userId: string) {
  const owner = await prisma.user.findFirst({
    where: {
      username: { equals: username, mode: "insensitive" },
      id: { not: userId },
    },
    select: { id: true },
  });
  return !owner;
}

export async function GET(request: Request) {
  try {
    const session = await getSession();
    if (!session) return errorResponse("Unauthorized", 401);

    const candidate = new URL(request.url).searchParams.get("username");
    if (candidate === null) {
      const user = await prisma.user.findUniqueOrThrow({
        where: { id: session.user.id },
        select: { username: true },
      });
      const response = successResponse(user);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
    const username = usernameSchema.parse(candidate);
    const available = await isUsernameAvailable(username, session.user.id);
    const response = successResponse({ available });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error) {
    return handleApiError(error);
  }
}

const profileSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    username: usernameSchema.nullable().optional(),
    bio: z.string().trim().max(500).nullable().optional(),
    locale: z.string().trim().max(35).nullable().optional(),
    timezone: z.string().trim().max(100).nullable().optional(),
    avatarUrl: z.string().url().max(2048).nullable().optional(),
  })
  .strict()
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "Add at least one profile field to update.",
  });

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const data = profileSchema.parse(await request.json());
    if (data.username && !(await isUsernameAvailable(data.username, session.user.id))) {
      return errorResponse("That username is already in use.", 409);
    }

    try {
      const user = await prisma.user.update({
        where: { id: session.user.id },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.username !== undefined ? { username: data.username } : {}),
          ...(data.bio !== undefined ? { bio: data.bio } : {}),
          ...(data.locale !== undefined ? { locale: data.locale } : {}),
          ...(data.timezone !== undefined ? { timezone: data.timezone } : {}),
          ...(data.avatarUrl !== undefined ? { avatarUrl: data.avatarUrl } : {}),
        },
        select: {
          name: true,
          username: true,
          bio: true,
          locale: true,
          timezone: true,
          avatarUrl: true,
        },
      });

      return successResponse(user, "Profile updated successfully.");
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        return errorResponse("That username is already in use.", 409);
      }
      throw error;
    }
  } catch (error) {
    return handleApiError(error);
  }
}
