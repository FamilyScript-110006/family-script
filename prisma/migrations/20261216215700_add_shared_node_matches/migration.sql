CREATE TYPE "SharedNodeMatchDecision" AS ENUM ('MERGED', 'KEPT_SEPARATE');

ALTER TABLE "invitations"
ADD COLUMN "hostAccessRevokedAt" TIMESTAMP(3);

CREATE TABLE "shared_node_matches" (
    "id" TEXT NOT NULL,
    "invitationId" TEXT NOT NULL,
    "sourceNodeId" TEXT NOT NULL,
    "targetNodeId" TEXT,
    "decision" "SharedNodeMatchDecision" NOT NULL,
    "reviewedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_node_matches_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "shared_node_matches_invitationId_sourceNodeId_key"
ON "shared_node_matches"("invitationId", "sourceNodeId");

CREATE INDEX "shared_node_matches_targetNodeId_idx"
ON "shared_node_matches"("targetNodeId");

ALTER TABLE "shared_node_matches"
ADD CONSTRAINT "shared_node_matches_invitationId_fkey"
FOREIGN KEY ("invitationId") REFERENCES "invitations"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "shared_node_matches_sourceNodeId_fkey"
FOREIGN KEY ("sourceNodeId") REFERENCES "tree_nodes"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "shared_node_matches_targetNodeId_fkey"
FOREIGN KEY ("targetNodeId") REFERENCES "tree_nodes"("id")
ON DELETE CASCADE ON UPDATE CASCADE,
ADD CONSTRAINT "shared_node_matches_reviewedById_fkey"
FOREIGN KEY ("reviewedById") REFERENCES "users"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
