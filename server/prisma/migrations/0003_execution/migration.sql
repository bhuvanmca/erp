-- CreateEnum
CREATE TYPE "ExecStatus" AS ENUM ('PLANNED', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "MaterialOrderStatus" AS ENUM ('REQUESTED', 'ORDERED', 'DELIVERED', 'CANCELLED');

-- CreateTable
CREATE TABLE "SiteVisit" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "visitDate" TIMESTAMP(3) NOT NULL,
    "status" "ExecStatus" NOT NULL DEFAULT 'PLANNED',
    "assignedToId" INTEGER,
    "contactPerson" TEXT,
    "findings" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SiteVisit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataCollection" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "collectedDate" TIMESTAMP(3) NOT NULL,
    "status" "ExecStatus" NOT NULL DEFAULT 'PLANNED',
    "assignedToId" INTEGER,
    "documents" TEXT[],
    "details" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DataCollection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialOrder" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "orderDate" TIMESTAMP(3) NOT NULL,
    "expectedDate" TIMESTAMP(3),
    "deliveredDate" TIMESTAMP(3),
    "status" "MaterialOrderStatus" NOT NULL DEFAULT 'REQUESTED',
    "supplierId" INTEGER,
    "materials" TEXT NOT NULL,
    "amount" DECIMAL(14,2),
    "assignedToId" INTEGER,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MaterialOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Installation" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "completedDate" TIMESTAMP(3),
    "status" "ExecStatus" NOT NULL DEFAULT 'PLANNED',
    "assignedToId" INTEGER,
    "team" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Installation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostInstallation" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "inspectionDate" TIMESTAMP(3) NOT NULL,
    "status" "ExecStatus" NOT NULL DEFAULT 'PLANNED',
    "assignedToId" INTEGER,
    "handoverDone" BOOLEAN NOT NULL DEFAULT false,
    "rating" INTEGER,
    "customerFeedback" TEXT,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PostInstallation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Warranty" (
    "id" SERIAL NOT NULL,
    "number" TEXT NOT NULL,
    "salesOrderId" INTEGER NOT NULL,
    "productId" INTEGER,
    "itemDescription" TEXT NOT NULL,
    "serialNo" TEXT,
    "provider" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "assignedToId" INTEGER,
    "notes" TEXT,
    "createdById" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Warranty_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SiteVisit_number_key" ON "SiteVisit"("number");

-- CreateIndex
CREATE INDEX "SiteVisit_salesOrderId_idx" ON "SiteVisit"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "DataCollection_number_key" ON "DataCollection"("number");

-- CreateIndex
CREATE INDEX "DataCollection_salesOrderId_idx" ON "DataCollection"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "MaterialOrder_number_key" ON "MaterialOrder"("number");

-- CreateIndex
CREATE INDEX "MaterialOrder_salesOrderId_idx" ON "MaterialOrder"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "Installation_number_key" ON "Installation"("number");

-- CreateIndex
CREATE INDEX "Installation_salesOrderId_idx" ON "Installation"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "PostInstallation_number_key" ON "PostInstallation"("number");

-- CreateIndex
CREATE INDEX "PostInstallation_salesOrderId_idx" ON "PostInstallation"("salesOrderId");

-- CreateIndex
CREATE UNIQUE INDEX "Warranty_number_key" ON "Warranty"("number");

-- CreateIndex
CREATE INDEX "Warranty_salesOrderId_idx" ON "Warranty"("salesOrderId");

-- CreateIndex
CREATE INDEX "Warranty_endDate_idx" ON "Warranty"("endDate");

-- AddForeignKey
ALTER TABLE "SiteVisit" ADD CONSTRAINT "SiteVisit_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SiteVisit" ADD CONSTRAINT "SiteVisit_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataCollection" ADD CONSTRAINT "DataCollection_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataCollection" ADD CONSTRAINT "DataCollection_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialOrder" ADD CONSTRAINT "MaterialOrder_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialOrder" ADD CONSTRAINT "MaterialOrder_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialOrder" ADD CONSTRAINT "MaterialOrder_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installation" ADD CONSTRAINT "Installation_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Installation" ADD CONSTRAINT "Installation_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostInstallation" ADD CONSTRAINT "PostInstallation_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostInstallation" ADD CONSTRAINT "PostInstallation_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warranty" ADD CONSTRAINT "Warranty_salesOrderId_fkey" FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warranty" ADD CONSTRAINT "Warranty_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Warranty" ADD CONSTRAINT "Warranty_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Grant the new Execution permissions to the built-in roles on existing installs.
-- (The seed only fills permissions for roles that have none; on a fresh database
-- the roles do not exist yet, so these insert nothing and the seed does the work.)
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", p.perm
FROM "Role" r CROSS JOIN unnest(ARRAY['execution:read', 'execution:write']) AS p(perm)
WHERE r."name" IN ('Project Manager', 'Technician', 'Service')
ON CONFLICT DO NOTHING;

-- Project managers pick the supplier on a material order.
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", 'suppliers:read' FROM "Role" r WHERE r."name" = 'Project Manager'
ON CONFLICT DO NOTHING;

-- Technicians pick the sales order a record belongs to, so they need to see orders.
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", 'orders:read' FROM "Role" r WHERE r."name" = 'Technician'
ON CONFLICT DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT r."id", 'execution:read' FROM "Role" r WHERE r."name" = 'Sales'
ON CONFLICT DO NOTHING;
