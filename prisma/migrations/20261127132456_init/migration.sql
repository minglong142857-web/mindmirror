-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Conversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Message_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Message_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Evidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "quote" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL,
    "sourceId" TEXT,
    "sensitivity" TEXT NOT NULL DEFAULT 'low',
    "kind" TEXT NOT NULL DEFAULT 'observation',
    "conversationId" TEXT,
    "messageId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME,
    CONSTRAINT "Evidence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Evidence_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Evidence_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CognitiveItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'general',
    "status" TEXT NOT NULL DEFAULT 'hypothesis',
    "confidence" REAL NOT NULL DEFAULT 0.5,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "archivedAt" DATETIME,
    CONSTRAINT "CognitiveItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CognitiveItemEvidence" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "cognitiveItemId" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "polarity" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CognitiveItemEvidence_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CognitiveItemEvidence_cognitiveItemId_fkey" FOREIGN KEY ("cognitiveItemId") REFERENCES "CognitiveItem" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CognitiveItemEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DecisionScenario" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" JSONB NOT NULL,
    "contextTags" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DecisionScenario_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Prediction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "choice" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "confidence" REAL NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Prediction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Prediction_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "DecisionScenario" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DecisionSample" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "scenarioId" TEXT NOT NULL,
    "predictionId" TEXT NOT NULL,
    "actualChoice" TEXT NOT NULL,
    "actualReason" TEXT NOT NULL,
    "answeredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DecisionSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DecisionSample_scenarioId_fkey" FOREIGN KEY ("scenarioId") REFERENCES "DecisionScenario" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DecisionSample_predictionId_fkey" FOREIGN KEY ("predictionId") REFERENCES "Prediction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PredictionEvaluation" (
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
    CONSTRAINT "PredictionEvaluation_predictionId_fkey" FOREIGN KEY ("predictionId") REFERENCES "Prediction" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PredictionEvaluation_decisionSampleId_fkey" FOREIGN KEY ("decisionSampleId") REFERENCES "DecisionSample" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ShadowTask" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "draft" TEXT,
    "finalText" TEXT,
    "feedback" TEXT,
    "selfRating" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "completedAt" DATETIME,
    CONSTRAINT "ShadowTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ModelRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "purpose" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "inputHash" TEXT,
    "resultMeta" JSONB,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ModelRun_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UserCorrection" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "cognitiveItemId" TEXT,
    "evidenceId" TEXT,
    "targetType" TEXT NOT NULL,
    "correctionType" TEXT NOT NULL,
    "details" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserCorrection_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserCorrection_cognitiveItemId_fkey" FOREIGN KEY ("cognitiveItemId") REFERENCES "CognitiveItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "UserCorrection_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "Conversation_userId_updatedAt_idx" ON "Conversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "Message_userId_createdAt_idx" ON "Message"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "Evidence_userId_createdAt_idx" ON "Evidence"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Evidence_userId_sensitivity_idx" ON "Evidence"("userId", "sensitivity");

-- CreateIndex
CREATE INDEX "Evidence_conversationId_idx" ON "Evidence"("conversationId");

-- CreateIndex
CREATE INDEX "CognitiveItem_userId_status_idx" ON "CognitiveItem"("userId", "status");

-- CreateIndex
CREATE INDEX "CognitiveItem_userId_category_scope_idx" ON "CognitiveItem"("userId", "category", "scope");

-- CreateIndex
CREATE INDEX "CognitiveItemEvidence_userId_polarity_idx" ON "CognitiveItemEvidence"("userId", "polarity");

-- CreateIndex
CREATE INDEX "CognitiveItemEvidence_evidenceId_idx" ON "CognitiveItemEvidence"("evidenceId");

-- CreateIndex
CREATE UNIQUE INDEX "CognitiveItemEvidence_cognitiveItemId_evidenceId_key" ON "CognitiveItemEvidence"("cognitiveItemId", "evidenceId");

-- CreateIndex
CREATE INDEX "DecisionScenario_userId_status_createdAt_idx" ON "DecisionScenario"("userId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Prediction_userId_createdAt_idx" ON "Prediction"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "Prediction_scenarioId_idx" ON "Prediction"("scenarioId");

-- CreateIndex
CREATE UNIQUE INDEX "DecisionSample_predictionId_key" ON "DecisionSample"("predictionId");

-- CreateIndex
CREATE INDEX "DecisionSample_userId_answeredAt_idx" ON "DecisionSample"("userId", "answeredAt");

-- CreateIndex
CREATE UNIQUE INDEX "PredictionEvaluation_predictionId_key" ON "PredictionEvaluation"("predictionId");

-- CreateIndex
CREATE UNIQUE INDEX "PredictionEvaluation_decisionSampleId_key" ON "PredictionEvaluation"("decisionSampleId");

-- CreateIndex
CREATE INDEX "PredictionEvaluation_userId_createdAt_idx" ON "PredictionEvaluation"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "ShadowTask_userId_status_updatedAt_idx" ON "ShadowTask"("userId", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "ModelRun_userId_purpose_createdAt_idx" ON "ModelRun"("userId", "purpose", "createdAt");

-- CreateIndex
CREATE INDEX "UserCorrection_userId_createdAt_idx" ON "UserCorrection"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "UserCorrection_cognitiveItemId_idx" ON "UserCorrection"("cognitiveItemId");

-- CreateIndex
CREATE INDEX "UserCorrection_evidenceId_idx" ON "UserCorrection"("evidenceId");
