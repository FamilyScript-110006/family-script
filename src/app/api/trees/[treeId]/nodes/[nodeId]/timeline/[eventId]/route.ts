import { NextRequest } from "next/server";
import { z } from "zod";
import { TimelineEventCategory, TimelineDatePrecision } from "@prisma/client";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { prisma } from "@/config/database";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema, nodeIdSchema } from "@/modules/tree/tree.validator";
const treeService = new TreeService(new TreeRepository(prisma));
const updateSchema = z.object({
  title: z.string().trim().min(1).max(255).optional(),
  description: z.string().trim().max(10000).nullable().optional(),
  category: z.nativeEnum(TimelineEventCategory).optional(),
  eventDate: z.coerce.date().optional(),
  datePrecision: z.nativeEnum(TimelineDatePrecision).optional(),
  location: z.string().trim().max(255).nullable().optional(),
  destination: z.string().trim().max(255).nullable().optional(),
  participantIds: z.array(z.string().cuid()).max(100).optional(),
});
type Params = { params: Promise<{ treeId: string; nodeId: string; eventId: string }> };
export async function PATCH(request: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const p = await params;
    const { treeId } = treeIdSchema.parse(p);
    const { nodeId } = nodeIdSchema.parse(p);
    await treeService.assertCanEditTree(treeId, session.user.id, "edit timeline events");
    const data = updateSchema.parse(await request.json());
    const update: any = { ...data };
    delete update.participantIds;
    // One transaction: the participant swap and the event update succeed or fail together.
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.timelineEvent.findFirst({ where: { id: p.eventId, treeId, source: "CUSTOM", deletedAt: null, participants: { some: { nodeId } } }, select: { id: true } });
      if (!existing) return { error: Response.json({ success: false, message: "Custom timeline event not found." }, { status: 404 }) };
      if (data.participantIds) {
        const ids = [...new Set([nodeId, ...data.participantIds])];
        const count = await tx.treeNode.count({ where: { id: { in: ids }, treeId, deletedAt: null } });
        if (count !== ids.length) return { error: Response.json({ success: false, message: "One or more participants do not belong to this family tree." }, { status: 400 }) };
        await tx.timelineEventParticipant.deleteMany({ where: { eventId: existing.id } });
        update.participants = { create: ids.map((id) => ({ nodeId: id })) };
      }
      const event = await tx.timelineEvent.update({ where: { id: existing.id }, data: update, include: { participants: { include: { node: { select: { id: true, firstName: true, lastName: true, displayName: true, avatarUrl: true } } } }, media: true } });
      return { event };
    });
    if ("error" in result) return result.error;
    const { event } = result;
    return successResponse({ ...event, participants: event.participants.map((p) => ({ id: p.node.id, name: p.node.displayName || [p.node.firstName, p.node.lastName].filter(Boolean).join(" "), avatarUrl: p.node.avatarUrl })) }, "Timeline event updated successfully.");
  } catch (error) { return handleApiError(error); }
}
export async function DELETE(_request: NextRequest, { params }: Params) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const p = await params;
    const { treeId } = treeIdSchema.parse(p);
    const { nodeId } = nodeIdSchema.parse(p);
    await treeService.assertCanEditTree(treeId, session.user.id, "delete timeline events");
    const existing = await prisma.timelineEvent.findFirst({ where: { id: p.eventId, treeId, source: "CUSTOM", deletedAt: null, participants: { some: { nodeId } } }, select: { id: true } });
    if (!existing) return Response.json({ success: false, message: "Custom timeline event not found." }, { status: 404 });
    await prisma.timelineEvent.update({ where: { id: existing.id }, data: { deletedAt: new Date() } });
    return successResponse(null, "Timeline event deleted successfully.");
  } catch (error) { return handleApiError(error); }
}
