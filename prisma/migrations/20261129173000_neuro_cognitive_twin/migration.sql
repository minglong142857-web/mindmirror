-- CreateTable
CREATE TABLE "CalibrationTrial" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "stimulusId" TEXT NOT NULL,
    "paradigm" TEXT NOT NULL,
    "presentationMode" TEXT NOT NULL DEFAULT 'narrative',
    "chosenKey" TEXT NOT NULL,
    "rtMs" INTEGER NOT NULL,
    "optionSwitches" INTEGER NOT NULL DEFAULT 0,
    "confidence" REAL NOT NULL DEFAULT 0.75,
    "rewardOutcome" REAL,
    "timePressure" BOOLEAN NOT NULL DEFAULT false,
    "provenance" TEXT NOT NULL DEFAULT 'human',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CalibrationTrial_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CorpusSample" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "sourceLabel" TEXT NOT NULL DEFAULT 'manual_paste',
    "sensitivity" TEXT NOT NULL DEFAULT 'low',
    "provenance" TEXT NOT NULL DEFAULT 'human',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CorpusSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EpisodicCase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "context" TEXT NOT NULL,
    "chosenAction" TEXT NOT NULL,
    "rejectedAlternative" TEXT,
    "outcomeValence" REAL NOT NULL DEFAULT 1.0,
    "rationale" TEXT NOT NULL,
    "tags" JSONB NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'corpus_import',
    "provenance" TEXT NOT NULL DEFAULT 'human',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EpisodicCase_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TwinDuelRound" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "templateId" TEXT,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "optionsJson" JSONB NOT NULL,
    "sealHash" TEXT NOT NULL,
    "sealedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "twinChosenKey" TEXT NOT NULL,
    "baseChosenKey" TEXT NOT NULL,
    "twinConfidence" REAL NOT NULL,
    "baseConfidence" REAL NOT NULL,
    "predictedRtMs" INTEGER NOT NULL,
    "conflictEntropy" REAL NOT NULL,
    "thoughtTraceJson" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'sealed',
    "humanChosenKey" TEXT,
    "humanRtMs" INTEGER,
    "humanOptionSwitches" INTEGER,
    "humanConfidence" REAL,
    "humanRationale" TEXT,
    "provenance" TEXT NOT NULL DEFAULT 'human',
    "revealedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TwinDuelRound_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "CalibrationTrial_userId_paradigm_createdAt_idx" ON "CalibrationTrial"("userId", "paradigm", "createdAt");
CREATE INDEX "CalibrationTrial_userId_provenance_idx" ON "CalibrationTrial"("userId", "provenance");
CREATE INDEX "CorpusSample_userId_createdAt_idx" ON "CorpusSample"("userId", "createdAt");
CREATE INDEX "EpisodicCase_userId_sourceType_createdAt_idx" ON "EpisodicCase"("userId", "sourceType", "createdAt");
CREATE INDEX "TwinDuelRound_userId_status_createdAt_idx" ON "TwinDuelRound"("userId", "status", "createdAt");
