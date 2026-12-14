import { NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { errorResponse, successResponse } from "@/lib/api-response";
import { hitRateLimit, rateLimitedResponse } from "@/lib/rate-limit";
import { AVATAR_MAX_BYTES, checkImageMeta, sniffImage } from "@/lib/storage/image-validation";
import { getStorage, timelineEventKey } from "@/lib/storage/imagekit";
import { prisma } from "@/config/database";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema, nodeIdSchema } from "@/modules/tree/tree.validator";
const treeService = new TreeService(new TreeRepository(prisma));
type Params = { params: Promise<{ treeId: string; nodeId: string; eventId: string }> };
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const p = await params;
    const { treeId } = treeIdSchema.parse(p);
    const { nodeId } = nodeIdSchema.parse(p);
    await treeService.assertCanEditTree(treeId, session.user.id, "add timeline photographs");
    const event = await prisma.timelineEvent.findFirst({ where: { id: p.eventId, treeId, source: "CUSTOM", deletedAt: null, participants: { some: { nodeId } } }, select: { id: true } });
    if (!event) return errorResponse("Timeline event not found.", 404);
    const limited = hitRateLimit(`timeline-upload:${session.user.id}`, 20, 60);
    if (limited.limited) return rateLimitedResponse(limited.retryAfterSeconds);
    const storage = getStorage();
    if (!storage) return errorResponse("ImageKit upload isn't configured on this server.", 501);
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > AVATAR_MAX_BYTES + 64 * 1024) return errorResponse("Photos must be 5 MB or smaller.", 413);
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return errorResponse("Choose a photograph to upload.", 400);
    const metaError = checkImageMeta(file);
    if (metaError) return errorResponse(metaError, file.size > AVATAR_MAX_BYTES ? 413 : 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const kind = sniffImage(bytes);
    if (!kind) return errorResponse("That file isn't a JPG, PNG or WebP photo.", 415);
    const uploaded = await storage.putDetailed(timelineEventKey(treeId, event.id, kind.ext), bytes, kind.mime);
    const media = await prisma.timelineEventMedia.create({ data: { eventId: event.id, fileId: uploaded.fileId, fileUrl: uploaded.url, mimeType: kind.mime, fileSize: file.size } });
    return successResponse(media, "Timeline photograph uploaded successfully.", 201);
  } catch (error) { return handleApiError(error); }
}
