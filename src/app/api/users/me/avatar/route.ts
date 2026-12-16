import { NextRequest } from "next/server";

import { errorResponse, successResponse } from "@/lib/api-response";
import { getSession } from "@/lib/auth/session";
import { hitRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { AVATAR_MAX_BYTES, checkImageMeta, sniffImage } from "@/lib/storage/image-validation";
import { getStorage, userAvatarKey } from "@/lib/storage/imagekit";
import { handleApiError } from "@/lib/api-error";

const UPLOAD_LIMIT = { limit: 10, windowSeconds: 60 };

export async function POST(request: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const limited = hitRateLimit(
      `profile-avatar-upload:${session.user.id}`,
      UPLOAD_LIMIT.limit,
      UPLOAD_LIMIT.windowSeconds,
    );
    if (limited.limited) return rateLimitedResponse(limited.retryAfterSeconds);

    const storage = getStorage();
    if (!storage) {
      return errorResponse("Photo upload isn't set up on this server yet.", 501);
    }

    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > AVATAR_MAX_BYTES + 64 * 1024) {
      return errorResponse("Photos must be 5 MB or smaller.", 413);
    }

    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) {
      return errorResponse("Choose a photo to upload.", 400);
    }

    const metaError = checkImageMeta(file);
    if (metaError) return errorResponse(metaError, file.size > AVATAR_MAX_BYTES ? 413 : 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(bytes);
    if (!kind) return errorResponse("That file isn't a JPG, PNG or WebP photo.", 415);

    try {
      const url = await storage.put(userAvatarKey(session.user.id, kind.ext), bytes, kind.mime);
      return successResponse({ url }, "Profile photo uploaded successfully.", 201);
    } catch (error) {
      console.error("Profile photo upload failed:", error);
      return errorResponse("Couldn't save the photo. Please try again.", 502);
    }
  } catch (error) {
    return handleApiError(error);
  }
}
