-- 0_baseline already created the domain tables. Role, settings and reports
-- are in the preceding migrations. Apply only the remaining user fields.
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'DELETED');

ALTER TABLE "users"
  ADD COLUMN "username" TEXT,
  ADD COLUMN "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE';

CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
CREATE INDEX "users_status_idx" ON "users"("status");
