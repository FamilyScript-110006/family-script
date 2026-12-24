CREATE TYPE "InvitationKind" AS ENUM ('TREE_MEMBER', 'NODE_LINK');
CREATE TYPE "SharedTreeAccessLevel" AS ENUM ('VIEWER_FULL', 'VIEWER_LIMITED', 'EDITOR');
CREATE TYPE "SharedTreeAudience" AS ENUM ('REQUESTER', 'SELECTED', 'CURRENT_MEMBERS');

ALTER TABLE "invitations"
ADD COLUMN "kind" "InvitationKind" NOT NULL DEFAULT 'TREE_MEMBER',
ADD COLUMN "connectedNodeId" TEXT,
ADD COLUMN "connectionRelation" TEXT,
ADD COLUMN "connectionSubOption" TEXT,
ADD COLUMN "sourceTreeId" TEXT,
ADD COLUMN "sourceNodeId" TEXT,
ADD COLUMN "linkedNodeId" TEXT,
ADD COLUMN "sharedAccessLevel" "SharedTreeAccessLevel",
ADD COLUMN "maxGenerationDepth" INTEGER,
ADD COLUMN "sharedAudience" "SharedTreeAudience",
ADD COLUMN "revokedAt" TIMESTAMP(3);

CREATE TABLE "invitation_recipients" (
    "invitationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "invitation_recipients_pkey" PRIMARY KEY ("invitationId", "userId")
);

CREATE INDEX "invitations_sourceTreeId_idx" ON "invitations"("sourceTreeId");
CREATE INDEX "invitations_connectedNodeId_idx" ON "invitations"("connectedNodeId");
CREATE INDEX "invitations_linkedNodeId_idx" ON "invitations"("linkedNodeId");
CREATE INDEX "invitation_recipients_userId_idx" ON "invitation_recipients"("userId");

ALTER TABLE "invitations"
ADD CONSTRAINT "invitations_connectedNodeId_fkey"
FOREIGN KEY ("connectedNodeId") REFERENCES "tree_nodes"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "invitations_sourceTreeId_fkey"
FOREIGN KEY ("sourceTreeId") REFERENCES "trees"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "invitations_sourceNodeId_fkey"
FOREIGN KEY ("sourceNodeId") REFERENCES "tree_nodes"("id")
ON DELETE SET NULL ON UPDATE CASCADE,
ADD CONSTRAINT "invitations_linkedNodeId_fkey"
FOREIGN KEY ("linkedNodeId") REFERENCES "tree_nodes"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "invitation_recipients"
ADD CONSTRAINT "invitation_recipients_invitationId_fkey"
FOREIGN KEY ("invitationId") REFERENCES "invitations"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "invitation_recipients_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
