-- Multi-center Phase 2 (§6.10): remove the TEMP-PHASE1 column defaults.
-- The tenant-scoping Prisma extension now supplies centerId on every
-- center-mode create (and services pass it explicitly), so a bare INSERT
-- without centerId must fail at the DB level instead of silently landing
-- in Center #1. System-scope writes pass centerId explicitly per row.

ALTER TABLE "Group" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "StudentProfile" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "MonthlyPointsArchive" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "ParentStudent" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "Attendance" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "Payment" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "PointsLog" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "TestAttempt" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "MockAttempt" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "Notification" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "VideoPurchase" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "MockPurchase" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "NewsEmailCampaign" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "MockStagedMedia" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "Setting" ALTER COLUMN "centerId" DROP DEFAULT;
ALTER TABLE "User" ALTER COLUMN "centerId" DROP DEFAULT;
