CREATE TYPE "ProfileSuggestionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "ProfileSuggestionSource" AS ENUM ('SUGGESTION', 'DIRECT_EDIT');

CREATE TABLE "profile_suggestions" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "nodeId" TEXT NOT NULL,
    "field" VARCHAR(64) NOT NULL,
    "value" JSONB NOT NULL,
    "previousValue" JSONB,
    "source" "ProfileSuggestionSource" NOT NULL DEFAULT 'SUGGESTION',
    "status" "ProfileSuggestionStatus" NOT NULL DEFAULT 'PENDING',
    "createdById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    CONSTRAINT "profile_suggestions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "profile_suggestions_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "trees"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "profile_suggestions_nodeId_fkey" FOREIGN KEY ("nodeId") REFERENCES "tree_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "profile_suggestions_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "profile_suggestions_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "profile_suggestions_treeId_nodeId_status_idx" ON "profile_suggestions"("treeId", "nodeId", "status");
CREATE INDEX "profile_suggestions_createdById_idx" ON "profile_suggestions"("createdById");
