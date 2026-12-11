CREATE TABLE "tree_layout_preferences" (
    "treeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "offsets" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tree_layout_preferences_pkey" PRIMARY KEY ("treeId", "userId")
);

ALTER TABLE "tree_layout_preferences"
ADD CONSTRAINT "tree_layout_preferences_treeId_fkey"
FOREIGN KEY ("treeId") REFERENCES "trees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "tree_layout_preferences"
ADD CONSTRAINT "tree_layout_preferences_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
