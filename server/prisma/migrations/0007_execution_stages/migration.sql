-- Execution stages become configurable rows (ExecutionStage), with one ExecutionStep per order and
-- stage (done date, who, note) and photos. The six fixed stage tables are copied over, then dropped.
-- Also: CompanySetting.financialYears, the years offered in the header Year filter.

ALTER TABLE "CompanySetting" ADD COLUMN "financialYears" INTEGER[] DEFAULT ARRAY[]::INTEGER[];

CREATE TABLE "ExecutionStage" (
    "id" SERIAL NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExecutionStage_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ExecutionStage_name_key" ON "ExecutionStage"("name");

CREATE TABLE "ExecutionStep" (
    "id" SERIAL NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "stageId" INTEGER NOT NULL,
    "doneAt" TIMESTAMP(3),
    "doneById" INTEGER,
    "note" TEXT,
    "updatedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ExecutionStep_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ExecutionStep_salesOrderId_stageId_key" ON "ExecutionStep"("salesOrderId", "stageId");
ALTER TABLE "ExecutionStep" ADD CONSTRAINT "ExecutionStep_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExecutionStep" ADD CONSTRAINT "ExecutionStep_stageId_fkey" FOREIGN KEY ("stageId") REFERENCES "ExecutionStage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ExecutionStep" ADD CONSTRAINT "ExecutionStep_doneById_fkey" FOREIGN KEY ("doneById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "ExecutionPhoto" (
    "id" SERIAL NOT NULL,
    "stepId" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "uploadedById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ExecutionPhoto_pkey" PRIMARY KEY ("id")
);
ALTER TABLE "ExecutionPhoto" ADD CONSTRAINT "ExecutionPhoto_stepId_fkey" FOREIGN KEY ("stepId") REFERENCES "ExecutionStep"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The six stages that were fixed until now, in their order.
INSERT INTO "ExecutionStage" ("name", "sortOrder") VALUES
  ('Site visit', 1), ('Data collection', 2), ('Material order', 3),
  ('Installation', 4), ('Post installation', 5), ('Warranty details', 6);

-- Copy what was ticked: the first record per order and stage, done when it was created.
INSERT INTO "ExecutionStep" ("salesOrderId", "stageId", "doneAt", "doneById", "createdAt", "updatedAt")
SELECT t."salesOrderId", s."id", t."createdAt",
       -- a creator who no longer exists is left blank rather than breaking the foreign key
       CASE WHEN EXISTS (SELECT 1 FROM "User" u WHERE u."id" = t."createdById") THEN t."createdById" END,
       t."createdAt", t."createdAt"
FROM (
  SELECT DISTINCT ON ("salesOrderId", stage) "salesOrderId", stage, "createdAt", "createdById" FROM (
    SELECT "salesOrderId", 'Site visit' AS stage, "createdAt", "createdById" FROM "SiteVisit"
    UNION ALL SELECT "salesOrderId", 'Data collection', "createdAt", "createdById" FROM "DataCollection"
    UNION ALL SELECT "salesOrderId", 'Material order', "createdAt", "createdById" FROM "MaterialOrder"
    UNION ALL SELECT "salesOrderId", 'Installation', "createdAt", "createdById" FROM "Installation"
    UNION ALL SELECT "salesOrderId", 'Post installation', "createdAt", "createdById" FROM "PostInstallation"
    UNION ALL SELECT "salesOrderId", 'Warranty details', "createdAt", "createdById" FROM "Warranty"
  ) all_rows
  ORDER BY "salesOrderId", stage, "createdAt"
) t
JOIN "ExecutionStage" s ON s."name" = t.stage;

DROP TABLE "SiteVisit";
DROP TABLE "DataCollection";
DROP TABLE "MaterialOrder";
DROP TABLE "Installation";
DROP TABLE "PostInstallation";
DROP TABLE "Warranty";
