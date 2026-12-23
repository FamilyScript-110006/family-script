ALTER TYPE "RelationshipType" ADD VALUE 'OTHER';
ALTER TABLE "relationships" ADD COLUMN "label" VARCHAR(100);