-- RedefineTables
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
    CONSTRAINT "CognitiveItemEvidence_cognitiveItemId_fkey" FOREIGN KEY ("cognitiveItemId") REFERENCES "CognitiveItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CognitiveItemEvidence_evidenceId_fkey" FOREIGN KEY ("evidenceId") REFERENCES "Evidence" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_CognitiveItemEvidence" ("cognitiveItemId", "createdAt", "evidenceId", "id", "note", "polarity", "userId") SELECT "cognitiveItemId", "createdAt", "evidenceId", "id", "note", "polarity", "userId" FROM "CognitiveItemEvidence";
DROP TABLE "CognitiveItemEvidence";
ALTER TABLE "new_CognitiveItemEvidence" RENAME TO "CognitiveItemEvidence";
CREATE INDEX "CognitiveItemEvidence_userId_polarity_idx" ON "CognitiveItemEvidence"("userId", "polarity");
CREATE INDEX "CognitiveItemEvidence_evidenceId_idx" ON "CognitiveItemEvidence"("evidenceId");
CREATE UNIQUE INDEX "CognitiveItemEvidence_cognitiveItemId_evidenceId_key" ON "CognitiveItemEvidence"("cognitiveItemId", "evidenceId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
