-- Super admin portal: two-step verification on users, maintenance mode and announcement on settings.
ALTER TABLE "User" ADD COLUMN "totpSecret" TEXT;
ALTER TABLE "User" ADD COLUMN "totpEnabledAt" TIMESTAMP(3);

ALTER TABLE "CompanySetting" ADD COLUMN "maintenanceMode" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CompanySetting" ADD COLUMN "maintenanceMessage" TEXT;
ALTER TABLE "CompanySetting" ADD COLUMN "announcement" TEXT;
ALTER TABLE "CompanySetting" ADD COLUMN "announcementLevel" TEXT;
