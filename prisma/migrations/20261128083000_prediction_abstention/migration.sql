ALTER TABLE "Prediction" ADD COLUMN "abstained" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "Prediction" ADD COLUMN "abstainReason" TEXT;
