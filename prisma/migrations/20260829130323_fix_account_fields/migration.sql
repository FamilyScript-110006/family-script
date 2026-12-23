-- Preserve existing account identifiers and the uniqueness constraint.
ALTER TABLE "accounts" RENAME COLUMN "provider" TO "providerId";
ALTER TABLE "accounts" RENAME COLUMN "providerAccountId" TO "accountId";
ALTER INDEX "accounts_provider_providerAccountId_key" RENAME TO "accounts_providerId_accountId_key";
