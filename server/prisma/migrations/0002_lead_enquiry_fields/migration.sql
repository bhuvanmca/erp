-- CreateEnum
CREATE TYPE "CallOutcome" AS ENUM ('ANSWERED', 'NOT_ANSWERED', 'NOT_REACHABLE', 'CALL_BACK');

-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "enquiryDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "referredBy" TEXT,
ALTER COLUMN "name" DROP NOT NULL;

-- AlterTable
ALTER TABLE "LeadFollowUp" ADD COLUMN     "contactedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "outcome" "CallOutcome",
ALTER COLUMN "note" SET DEFAULT '';

-- CreateIndex
CREATE INDEX "Lead_enquiryDate_idx" ON "Lead"("enquiryDate");

-- Backfill: existing leads were enquired when they were entered; existing follow-ups happened when they were saved
UPDATE "Lead" SET "enquiryDate" = "createdAt";
UPDATE "LeadFollowUp" SET "contactedAt" = "createdAt";

-- Store Indian mobile numbers in one format (+91XXXXXXXXXX) so duplicates can be matched.
-- Matches 10 digits, optionally preceded by 91 or 0, ignoring spaces, dashes and the + sign.
UPDATE "Lead" SET "phone" = '+91' || right(regexp_replace("phone", '\D', '', 'g'), 10)
WHERE regexp_replace("phone", '\D', '', 'g') ~ '^(91|0)?[0-9]{10}$';

UPDATE "Customer" SET "phone" = '+91' || right(regexp_replace("phone", '\D', '', 'g'), 10)
WHERE regexp_replace("phone", '\D', '', 'g') ~ '^(91|0)?[0-9]{10}$';
