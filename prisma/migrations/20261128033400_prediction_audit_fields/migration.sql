-- Persist prediction audit metadata without rewriting existing rows.
ALTER TABLE "DecisionScenario" ADD COLUMN "provenance" TEXT NOT NULL DEFAULT 'unknown';
ALTER TABLE "Prediction" ADD COLUMN "usedItemIds" JSONB;
ALTER TABLE "Prediction" ADD COLUMN "provenance" TEXT NOT NULL DEFAULT 'unknown';
