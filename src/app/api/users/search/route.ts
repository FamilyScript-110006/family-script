import { NextRequest } from "next/server";

import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { hitRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { searchUsers } from "@/modules/user/user.search";

// Typing in the search box fires one request per pause; this is generous for that
// and still slows scraping.
const SEARCH_LIMIT = { limit: 40, windowSeconds: 60 };

/**
 * GET /api/users/search?q=
 * -> { id, name, city, avatarUrl, mutualRelatives }[]
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSession();

    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const limited = hitRateLimit(
      `user-search:${session.user.id}`,
      SEARCH_LIMIT.limit,
      SEARCH_LIMIT.windowSeconds,
    );
    if (limited.limited) return rateLimitedResponse(limited.retryAfterSeconds);

    const q = new URL(request.url).searchParams.get("q") ?? "";
    const normalizedQuery = q.trim().toLowerCase();
    if (
      normalizedQuery.includes("@") &&
      normalizedQuery === session.user.email.toLowerCase()
    ) {
      return Response.json(
        { success: false, message: "You can't invite your own account." },
        { status: 400 },
      );
    }

    const results = await searchUsers(prisma, session.user.id, q);

    return successResponse(results, "Users fetched successfully.");
  } catch (error) {
    return handleApiError(error);
  }
}
