-- Enforce matching user ownership across required parent-child relationships.
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CognitiveItemEvidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "cognitiveItemId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "polarity" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CognitiveItemEvidence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CognitiveItemEvidence_cognitiveItemId_userId_fkey" FOREIGN KEY ("cognitiveItemId", "userId") REFERENCES "CognitiveItem" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CognitiveItemEvidence_evidenceId_userId_fkey" FOREIGN KEY ("evidenceId", "userId") REFERENCES "Evidence" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CognitiveItemEvidence" ("cognitiveItemId", "createdAt", "evidenceId", "id", "note", "polarity", "userId") SELECT "cognitiveItemId", "createdAt", "evidenceId", "id", "note", "polarity", "userId" FROM "CognitiveItemEvidence";
DROP TABLE "CognitiveItemEvidence";
ALTER TABLE "new_CognitiveItemEvidence" RENAME TO "CognitiveItemEvidence";
CREATE INDEX "CognitiveItemEvidence_userId_polarity_idx" ON "CognitiveItemEvidence"("userId", "polarity");
CREATE INDEX "CognitiveItemEvidence_evidenceId_idx" ON "CognitiveItemEvidence"("evidenceId");
CREATE UNIQUE INDEX "CognitiveItemEvidence_cognitiveItemId_evidenceId_key" ON "CognitiveItemEvidence"("cognitiveItemId", "evidenceId");

CREATE TABLE "new_DecisionSample" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "predictionId" TEXT NOT NULL,
    "actualChoice" TEXT NOT NULL,
    "actualReason" TEXT NOT NULL,
    "answeredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DecisionSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DecisionSample_scenarioId_userId_fkey" FOREIGN KEY ("scenarioId", "userId") REFERENCES "DecisionScenario" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DecisionSample_predictionId_userId_fkey" FOREIGN KEY ("predictionId", "userId") REFERENCES "Prediction" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_DecisionSample" ("actualChoice", "actualReason", "answeredAt", "id", "predictionId", "scenarioId", "userId") SELECT "actualChoice", "actualReason", "answeredAt", "id", "predictionId", "scenarioId", "userId" FROM "DecisionSample";
DROP TABLE "DecisionSample";
ALTER TABLE "new_DecisionSample" RENAME TO "DecisionSample";
CREATE UNIQUE INDEX "DecisionSample_predictionId_key" ON "DecisionSample"("predictionId");
CREATE INDEX "DecisionSample_userId_answeredAt_idx" ON "DecisionSample"("userId", "answeredAt");
CREATE UNIQUE INDEX "DecisionSample_id_userId_key" ON "DecisionSample"("id", "userId");
CREATE UNIQUE INDEX "DecisionSample_predictionId_userId_key" ON "DecisionSample"("predictionId", "userId");

CREATE TABLE "new_Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_conversationId_userId_fkey" FOREIGN KEY ("conversationId", "userId") REFERENCES "Conversation" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Message" ("content", "conversationId", "createdAt", "id", "role", "userId") SELECT "content", "conversationId", "createdAt", "id", "role", "userId" FROM "Message";
DROP TABLE "Message";
ALTER TABLE "new_Message" RENAME TO "Message";
CREATE INDEX "Message_userId_createdAt_idx" ON "Message"("userId", "createdAt");
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");
CREATE UNIQUE INDEX "Message_id_userId_key" ON "Message"("id", "userId");

CREATE TABLE "new_Prediction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "confidence" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Prediction_scenarioId_userId_fkey" FOREIGN KEY ("scenarioId", "userId") REFERENCES "DecisionScenario" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Prediction" ("choice", "confidence", "createdAt", "id", "reason", "scenarioId", "userId") SELECT "choice", "confidence", "createdAt", "id", "reason", "scenarioId", "userId" FROM "Prediction";
DROP TABLE "Prediction";
ALTER TABLE "new_Prediction" RENAME TO "Prediction";
CREATE INDEX "Prediction_userId_createdAt_idx" ON "Prediction"("userId", "createdAt");
CREATE INDEX "Prediction_scenarioId_idx" ON "Prediction"("scenarioId");
CREATE UNIQUE INDEX "Prediction_id_userId_key" ON "Prediction"("id", "userId");

CREATE TABLE "new_PredictionEvaluation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "predictionId" TEXT NOT NULL,
    "decisionSampleId" TEXT NOT NULL,
    "choiceCorrect" BOOLEAN NOT NULL,
    "reasonScore" REAL NOT NULL,
    "calibrationError" REAL NOT NULL,
    "details" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PredictionEvaluation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PredictionEvaluation_predictionId_userId_fkey" FOREIGN KEY ("predictionId", "userId") REFERENCES "Prediction" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PredictionEvaluation_decisionSampleId_userId_fkey" FOREIGN KEY ("decisionSampleId", "userId") REFERENCES "DecisionSample" ("id", "userId") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_PredictionEvaluation" ("calibrationError", "choiceCorrect", "createdAt", "decisionSampleId", "details", "id", "predictionId", "reasonScore", "userId") SELECT "calibrationError", "choiceCorrect", "createdAt", "decisionSampleId", "details", "id", "predictionId", "reasonScore", "userId" FROM "PredictionEvaluation";
DROP TABLE "PredictionEvaluation";
ALTER TABLE "new_PredictionEvaluation" RENAME TO "PredictionEvaluation";
CREATE UNIQUE INDEX "PredictionEvaluation_predictionId_key" ON "PredictionEvaluation"("predictionId");
CREATE UNIQUE INDEX "PredictionEvaluation_decisionSampleId_key" ON "PredictionEvaluation"("decisionSampleId");
CREATE INDEX "PredictionEvaluation_userId_createdAt_idx" ON "PredictionEvaluation"("userId", "createdAt");
CREATE UNIQUE INDEX "PredictionEvaluation_predictionId_userId_key" ON "PredictionEvaluation"("predictionId", "userId");
CREATE UNIQUE INDEX "PredictionEvaluation_decisionSampleId_userId_key" ON "PredictionEvaluation"("decisionSampleId", "userId");

CREATE UNIQUE INDEX "CognitiveItem_id_userId_key" ON "CognitiveItem"("id", "userId");
CREATE UNIQUE INDEX "Conversation_id_userId_key" ON "Conversation"("id", "userId");
CREATE UNIQUE INDEX "DecisionScenario_id_userId_key" ON "DecisionScenario"("id", "userId");
CREATE UNIQUE INDEX "Evidence_id_userId_key" ON "Evidence"("id", "userId");

-- Optional SetNull relations retain userId, so SQLite triggers enforce their owner boundary.
CREATE TRIGGER "Evidence_conversation_owner_insert"
BEFORE INSERT ON "Evidence"
WHEN NEW."conversationId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "Conversation" WHERE "id" = NEW."conversationId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Evidence conversation must belong to the same user'); END;
CREATE TRIGGER "Evidence_conversation_owner_update"
BEFORE UPDATE OF "conversationId", "userId" ON "Evidence"
WHEN NEW."conversationId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "Conversation" WHERE "id" = NEW."conversationId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Evidence conversation must belong to the same user'); END;
CREATE TRIGGER "Evidence_message_owner_insert"
BEFORE INSERT ON "Evidence"
WHEN NEW."messageId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "Message" WHERE "id" = NEW."messageId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Evidence message must belong to the same user'); END;
CREATE TRIGGER "Evidence_message_owner_update"
BEFORE UPDATE OF "messageId", "userId" ON "Evidence"
WHEN NEW."messageId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "Message" WHERE "id" = NEW."messageId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Evidence message must belong to the same user'); END;
CREATE TRIGGER "UserCorrection_cognitive_item_owner_insert"
BEFORE INSERT ON "UserCorrection"
WHEN NEW."cognitiveItemId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "CognitiveItem" WHERE "id" = NEW."cognitiveItemId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Correction cognitive item must belong to the same user'); END;
CREATE TRIGGER "UserCorrection_cognitive_item_owner_update"
BEFORE UPDATE OF "cognitiveItemId", "userId" ON "UserCorrection"
WHEN NEW."cognitiveItemId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "CognitiveItem" WHERE "id" = NEW."cognitiveItemId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Correction cognitive item must belong to the same user'); END;
CREATE TRIGGER "UserCorrection_evidence_owner_insert"
BEFORE INSERT ON "UserCorrection"
WHEN NEW."evidenceId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "Evidence" WHERE "id" = NEW."evidenceId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Correction evidence must belong to the same user'); END;
CREATE TRIGGER "UserCorrection_evidence_owner_update"
BEFORE UPDATE OF "evidenceId", "userId" ON "UserCorrection"
WHEN NEW."evidenceId" IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM "Evidence" WHERE "id" = NEW."evidenceId" AND "userId" = NEW."userId"
)
BEGIN SELECT RAISE(ABORT, 'Correction evidence must belong to the same user'); END;

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
