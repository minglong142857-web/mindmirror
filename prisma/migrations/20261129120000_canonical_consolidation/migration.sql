-- Persist consolidated canonical-rule payloads and explicit supersession provenance.
ALTER TABLE "CognitiveItem" ADD COLUMN "canonicalRule" JSONB;
ALTER TABLE "CognitiveItem" ADD COLUMN "supersededById" TEXT;
CREATE INDEX "CognitiveItem_userId_supersededById_idx" ON "CognitiveItem"("userId", "supersededById");
