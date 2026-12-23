CREATE TABLE "tree_connections" (
    "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "invitedTreeId" TEXT NOT NULL,
    "localId" TEXT NOT NULL REFERENCES "tree_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "remoteId" TEXT NOT NULL REFERENCES "tree_nodes"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" TEXT NOT NULL,
    PRIMARY KEY ("userId", "invitedTreeId")
);
