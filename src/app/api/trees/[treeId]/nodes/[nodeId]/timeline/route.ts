import { NextRequest } from "next/server";
import { z } from "zod";
import { TimelineEventCategory, TimelineDatePrecision, RelationshipType, RelationshipStatus } from "@prisma/client";
import { getSession } from "@/lib/auth/session";
import { handleApiError } from "@/lib/api-error";
import { successResponse } from "@/lib/api-response";
import { prisma } from "@/config/database";
import { TreeRepository } from "@/modules/tree/tree.repository";
import { TreeService } from "@/modules/tree/tree.service";
import { treeIdSchema, nodeIdSchema } from "@/modules/tree/tree.validator";
import {
  deriveTimelineEvents,
  nodeDisplayName,
  serializeCustomEvent,
  sortTimelineEvents,
  type CustomEventRow,
  type DerivationNode,
  type TimelineEventDto,
} from "@/lib/tree/timeline-events";

const treeService = new TreeService(new TreeRepository(prisma));
const createSchema = z.object({
  title: z.string().trim().min(1).max(255),
  description: z.string().trim().max(10000).optional().nullable(),
  category: z.nativeEnum(TimelineEventCategory).default(TimelineEventCategory.OTHER),
  eventDate: z.coerce.date(),
  datePrecision: z.nativeEnum(TimelineDatePrecision).default(TimelineDatePrecision.DAY),
  location: z.string().trim().max(255).optional().nullable(),
  destination: z.string().trim().max(255).optional().nullable(),
  participantIds: z.array(z.string().cuid()).max(100).optional(),
  storyId: z.string().cuid().optional().nullable(),
});

export async function GET(_request: NextRequest, { params }: { params: Promise<{ treeId: string; nodeId: string }> }) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const resolved = await params;
    const { treeId } = treeIdSchema.parse(resolved);
    const { nodeId } = nodeIdSchema.parse(resolved);
    const { canEdit } = await treeService.getFamilyTimelineAccess(treeId, session.user.id);
    const node = await prisma.treeNode.findFirst({ where: { id: nodeId, treeId, deletedAt: null }, include: { familyProfile: true } });
    if (!node) return Response.json({ success: false, message: "Person not found." }, { status: 404 });

    const [custom, relationships] = await Promise.all([
      prisma.timelineEvent.findMany({
        where: { treeId, deletedAt: null, source: "CUSTOM", eventDate: { not: null }, participants: { some: { nodeId } } },
        include: { participants: { where: { node: { deletedAt: null } }, include: { node: { select: { id: true, firstName: true, lastName: true, displayName: true, avatarUrl: true } } } }, media: { orderBy: { sortOrder: "asc" } } },
      }),
      prisma.relationship.findMany({
        where: { treeId, status: RelationshipStatus.ACTIVE, type: { in: [RelationshipType.SPOUSE, RelationshipType.PARTNER] }, startDate: { not: null }, OR: [{ sourceNodeId: nodeId }, { targetNodeId: nodeId }] },
        include: { sourceNode: { select: { id: true, firstName: true, lastName: true, displayName: true, avatarUrl: true } }, targetNode: { select: { id: true, firstName: true, lastName: true, displayName: true, avatarUrl: true } } },
      }),
    ]);

    const people = new Map<string, DerivationNode>([[node.id, {
      id: node.id, firstName: node.firstName, lastName: node.lastName, displayName: node.displayName, avatarUrl: node.avatarUrl,
      birthDate: node.birthDate, birthPlace: node.birthPlace, deathDate: node.deathDate, deathPlace: node.deathPlace,
      marriageDate: node.familyProfile?.marriageDate ?? null,
    }]]);
    for (const rel of relationships) for (const other of [rel.sourceNode, rel.targetNode]) if (!people.has(other.id)) people.set(other.id, other);

    const events: TimelineEventDto[] = [
      ...deriveTimelineEvents({ nodes: [...people.values()], relationships, focusNodeId: nodeId }),
      ...custom.map((event) => serializeCustomEvent(event as CustomEventRow)).filter((event): event is TimelineEventDto => event !== null),
    ];
    return successResponse({ events: sortTimelineEvents(events), viewer: { canEdit } }, "Person timeline fetched successfully.");
  } catch (error) { return handleApiError(error); }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ treeId: string; nodeId: string }> }) {
  try {
    const session = await getSession();
    if (!session) return Response.json({ success: false, message: "Unauthorized" }, { status: 401 });
    const resolved = await params;
    const { treeId } = treeIdSchema.parse(resolved);
    const { nodeId } = nodeIdSchema.parse(resolved);
    await treeService.assertCanEditTree(treeId, session.user.id, "add timeline events");
    const node = await prisma.treeNode.findFirst({ where: { id: nodeId, treeId, deletedAt: null }, select: { id: true } });
    if (!node) return Response.json({ success: false, message: "Person not found." }, { status: 404 });
    const data = createSchema.parse(await request.json());
    const participantIds = [...new Set([nodeId, ...(data.participantIds ?? [])])];
    const participantCount = await prisma.treeNode.count({ where: { id: { in: participantIds }, treeId, deletedAt: null } });
    if (participantCount !== participantIds.length) return Response.json({ success: false, message: "One or more participants do not belong to this family tree." }, { status: 400 });
    if (data.storyId) {
      const story = await prisma.story.findFirst({ where: { id: data.storyId, treeId, deletedAt: null }, select: { id: true } });
      if (!story) return Response.json({ success: false, message: "Linked story not found." }, { status: 404 });
    }
    const event = await prisma.timelineEvent.create({
      data: { treeId, title: data.title, description: data.description || null, category: data.category, eventDate: data.eventDate, datePrecision: data.datePrecision, location: data.location || null, destination: data.destination || null, storyId: data.storyId || null, createdById: session.user.id, participants: { create: participantIds.map((id) => ({ nodeId: id })) } },
      include: { participants: { include: { node: { select: { id: true, firstName: true, lastName: true, displayName: true, avatarUrl: true } } } }, media: true },
    });
    return successResponse({ ...event, participants: event.participants.map((p) => ({ id: p.node.id, name: nodeDisplayName(p.node), avatarUrl: p.node.avatarUrl })) }, "Timeline event created successfully.", 201);
  } catch (error) { return handleApiError(error); }
}
