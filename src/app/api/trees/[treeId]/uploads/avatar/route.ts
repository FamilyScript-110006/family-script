import { headers } from "next/headers";
import { NextRequest } from "next/server";

import { auth } from "@/config/auth";
import { prisma } from "@/config/database";
import { handleApiError } from "@/lib/api-error";
import { errorResponse, successResponse } from "@/lib/api-response";
import { hitRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { AVATAR_MAX_BYTES, checkImageMeta, sniffImage } from "@/lib/storage/image-validation";
import { avatarKey, getStorage } from "@/lib/storage/imagekit";

import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema } from "@/modules/tree/tree.validator";

const treeService = new TreeService(new TreeRepository(prisma));

const UPLOAD_LIMIT = { limit: 20, windowSeconds: 60 };

/**
 * POST /api/trees/[treeId]/uploads/avatar   (multipart/form-data, field "file")
 * -> { url }
 *
 * Only stores the image and returns its URL. Saving that URL on a person is a
 * separate step (create person with avatarUrl, or PATCH the node), so the
 * existing node validation and permissions stay the single path for that.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ treeId: string }> }) {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) {
      return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }

    const { treeId } = treeIdSchema.parse(await params);

    // Same permission as editing people in this tree (OWNER / ADMIN / EDITOR).
    await treeService.assertCanEditTree(treeId, session.user.id, "add photos to this tree");

    const limited = hitRateLimit(`avatar-upload:${session.user.id}`, UPLOAD_LIMIT.limit, UPLOAD_LIMIT.windowSeconds);
    if (limited.limited) return rateLimitedResponse(limited.retryAfterSeconds);

    const storage = getStorage();
    if (!storage) {
      return errorResponse("Photo upload isn't set up on this server yet.", 501);
    }

    // Refuse obviously oversized bodies before reading them.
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

    let url: string;
    try {
      url = await storage.put(avatarKey(treeId, kind.ext), bytes, kind.mime);
    } catch (e) {
      console.error("Avatar upload failed:", e);
      return errorResponse("Couldn't save the photo. Please try again.", 502);
    }

    return successResponse({ url }, "Photo uploaded successfully.", 201);
  } catch (error) {
    return handleApiError(error);
  }
}
