-- The Execution stages' fields are being redefined: keep only each record's number and sales order link.
-- No execution records existed in production when this was written.

-- DropForeignKey
ALTER TABLE "SiteVisit" DROP CONSTRAINT "SiteVisit_assignedToId_fkey";

-- DropForeignKey
ALTER TABLE "DataCollection" DROP CONSTRAINT "DataCollection_assignedToId_fkey";

-- DropForeignKey
ALTER TABLE "MaterialOrder" DROP CONSTRAINT "MaterialOrder_supplierId_fkey";

-- DropForeignKey
ALTER TABLE "MaterialOrder" DROP CONSTRAINT "MaterialOrder_assignedToId_fkey";

-- DropForeignKey
ALTER TABLE "Installation" DROP CONSTRAINT "Installation_assignedToId_fkey";

-- DropForeignKey
ALTER TABLE "PostInstallation" DROP CONSTRAINT "PostInstallation_assignedToId_fkey";

-- DropForeignKey
ALTER TABLE "Warranty" DROP CONSTRAINT "Warranty_productId_fkey";

-- DropForeignKey
ALTER TABLE "Warranty" DROP CONSTRAINT "Warranty_assignedToId_fkey";

-- DropIndex
DROP INDEX "Warranty_endDate_idx";

-- AlterTable
ALTER TABLE "SiteVisit" DROP COLUMN "assignedToId",
DROP COLUMN "contactPerson",
DROP COLUMN "findings",
DROP COLUMN "notes",
DROP COLUMN "status",
DROP COLUMN "visitDate";

-- AlterTable
ALTER TABLE "DataCollection" DROP COLUMN "assignedToId",
DROP COLUMN "collectedDate",
DROP COLUMN "details",
DROP COLUMN "documents",
DROP COLUMN "notes",
DROP COLUMN "status";

-- AlterTable
ALTER TABLE "MaterialOrder" DROP COLUMN "amount",
DROP COLUMN "assignedToId",
DROP COLUMN "deliveredDate",
DROP COLUMN "expectedDate",
DROP COLUMN "materials",
DROP COLUMN "notes",
DROP COLUMN "orderDate",
DROP COLUMN "status",
DROP COLUMN "supplierId";

-- AlterTable
ALTER TABLE "Installation" DROP COLUMN "assignedToId",
DROP COLUMN "completedDate",
DROP COLUMN "notes",
DROP COLUMN "startDate",
DROP COLUMN "status",
DROP COLUMN "team";

-- AlterTable
ALTER TABLE "PostInstallation" DROP COLUMN "assignedToId",
DROP COLUMN "customerFeedback",
DROP COLUMN "handoverDone",
DROP COLUMN "inspectionDate",
DROP COLUMN "notes",
DROP COLUMN "rating",
DROP COLUMN "status";

-- AlterTable
ALTER TABLE "Warranty" DROP COLUMN "assignedToId",
DROP COLUMN "endDate",
DROP COLUMN "itemDescription",
DROP COLUMN "notes",
DROP COLUMN "productId",
DROP COLUMN "provider",
DROP COLUMN "serialNo",
DROP COLUMN "startDate";

-- DropEnum
DROP TYPE "ExecStatus";

-- DropEnum
DROP TYPE "MaterialOrderStatus";

