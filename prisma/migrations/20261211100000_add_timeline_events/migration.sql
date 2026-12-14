CREATE TYPE "TimelineEventCategory" AS ENUM ('BIRTH', 'MARRIAGE', 'MIGRATION', 'EDUCATION', 'CAREER', 'LOSS', 'MILESTONE', 'OTHER');
CREATE TYPE "TimelineDatePrecision" AS ENUM ('YEAR', 'MONTH', 'DAY');
CREATE TYPE "TimelineEventSource" AS ENUM ('CUSTOM', 'BIRTH', 'DEATH', 'MARRIAGE', 'PARTNERSHIP');

CREATE TABLE "timeline_events" (
  "id" TEXT NOT NULL,
  "treeId" TEXT NOT NULL,
  "category" "TimelineEventCategory" NOT NULL DEFAULT 'OTHER',
  "title" VARCHAR(255) NOT NULL,
  "description" TEXT,
  "eventDate" TIMESTAMP(3),
  "datePrecision" "TimelineDatePrecision" NOT NULL DEFAULT 'DAY',
  "location" VARCHAR(255),
  "destination" VARCHAR(255),
  "source" "TimelineEventSource" NOT NULL DEFAULT 'CUSTOM',
  "sourceNodeId" TEXT,
  "sourceRelationshipId" TEXT,
  "storyId" TEXT,
  "createdById" TEXT NOT NULL,
  "deletedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "timeline_events_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "timeline_event_participants" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "nodeId" TEXT NOT NULL,
  CONSTRAINT "timeline_event_participants_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "timeline_event_media" (
  "id" TEXT NOT NULL,
  "eventId" TEXT NOT NULL,
  "fileId" VARCHAR(255),
  "fileUrl" TEXT NOT NULL,
  "mimeType" VARCHAR(100),
  "fileSize" INTEGER,
  "width" INTEGER,
  "height" INTEGER,
  "caption" VARCHAR(500),
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "timeline_event_media_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "timeline_events_sourceNodeId_source_key" ON "timeline_events"("sourceNodeId", "source");
CREATE UNIQUE INDEX "timeline_events_sourceRelationshipId_source_key" ON "timeline_events"("sourceRelationshipId", "source");
CREATE INDEX "timeline_events_treeId_eventDate_idx" ON "timeline_events"("treeId", "eventDate");
CREATE INDEX "timeline_events_treeId_deletedAt_idx" ON "timeline_events"("treeId", "deletedAt");
CREATE UNIQUE INDEX "timeline_event_participants_eventId_nodeId_key" ON "timeline_event_participants"("eventId", "nodeId");
CREATE INDEX "timeline_event_participants_nodeId_idx" ON "timeline_event_participants"("nodeId");
CREATE INDEX "timeline_event_media_eventId_sortOrder_idx" ON "timeline_event_media"("eventId", "sortOrder");

ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "trees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_sourceNodeId_fkey" FOREIGN KEY ("sourceNodeId") REFERENCES "tree_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_sourceRelationshipId_fkey" FOREIGN KEY ("sourceRelationshipId") REFERENCES "relationships"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_storyId_fkey" FOREIGN KEY ("storyId") REFERENCES "stories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "timeline_events" ADD CONSTRAINT "timeline_events_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "timeline_event_participants" ADD CONSTRAINT "timeline_event_participants_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "timeline_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timeline_event_participants" ADD CONSTRAINT "timeline_event_participants_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "tree_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "timeline_event_media" ADD CONSTRAINT "timeline_event_media_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "timeline_events"("id") ON DELETE CASCADE ON UPDATE CASCADE;
