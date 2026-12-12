-- Multi-center Phase 1, step 1/3 (expand): additive columns only.
-- Adds the Center table and nullable centerId/username columns. NO new
-- constraints yet (backfill + constraints follow in the next two migrations),
-- so this step is safe to deploy on its own. Existing code keeps working:
-- old rows temporarily carry NULL centerId until the backfill migration runs
-- in the same deploy.
-- Rollback before step 3 runs: drop the new columns/table (data-preserving
-- rollback after any step = restore the pre-migration backup).

-- CreateEnum
CREATE TYPE "CenterStatus" AS ENUM ('active', 'suspended');

-- CreateTable
CREATE TABLE "Center" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "CenterStatus" NOT NULL DEFAULT 'active',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Tashkent',
    "locale" TEXT NOT NULL DEFAULT 'uz',
    "phone" TEXT,
    "address" TEXT,
    "telegramUrl" TEXT,
    "instagramUrl" TEXT,
    "logoKey" TEXT,
    "suspendedAt" TIMESTAMP(3),
    "suspendedReason" TEXT,
    "setupCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Center_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Center_slug_key" ON "Center"("slug");

-- AlterTable (USER): nullable centerId (NULL iff super_admin, CHECK in step 3),
-- nullable username for now (NOT NULL + unique in step 3 after backfill),
-- email becomes optional, mustChangePassword defaults false.
ALTER TABLE "User" ADD COLUMN "centerId" TEXT,
ADD COLUMN "username" TEXT,
ADD COLUMN "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "email" DROP NOT NULL;

-- AlterTable (DIRECT_REQUIRED, 15 tables): nullable for now; NOT NULL in step 3
ALTER TABLE "Group" ADD COLUMN "centerId" TEXT;
ALTER TABLE "StudentProfile" ADD COLUMN "centerId" TEXT;
ALTER TABLE "MonthlyPointsArchive" ADD COLUMN "centerId" TEXT;
ALTER TABLE "ParentStudent" ADD COLUMN "centerId" TEXT;
ALTER TABLE "Attendance" ADD COLUMN "centerId" TEXT;
ALTER TABLE "Payment" ADD COLUMN "centerId" TEXT;
ALTER TABLE "PointsLog" ADD COLUMN "centerId" TEXT;
ALTER TABLE "TestAttempt" ADD COLUMN "centerId" TEXT;
ALTER TABLE "MockAttempt" ADD COLUMN "centerId" TEXT;
ALTER TABLE "Notification" ADD COLUMN "centerId" TEXT;
ALTER TABLE "VideoPurchase" ADD COLUMN "centerId" TEXT;
ALTER TABLE "MockPurchase" ADD COLUMN "centerId" TEXT;
ALTER TABLE "NewsEmailCampaign" ADD COLUMN "centerId" TEXT;
ALTER TABLE "MockStagedMedia" ADD COLUMN "centerId" TEXT;

-- AlterTable (Setting): surrogate id + nullable centerId; PK swap in step 3
-- after the backfill assigns ids/centers to the existing global rows.
ALTER TABLE "Setting" ADD COLUMN "centerId" TEXT,
ADD COLUMN "id" TEXT;

-- AlterTable (LIBRARY_NULLABLE): NULL = platform library (final state already)
ALTER TABLE "Test" ADD COLUMN "centerId" TEXT;
ALTER TABLE "MockExam" ADD COLUMN "centerId" TEXT;
ALTER TABLE "VideoLesson" ADD COLUMN "centerId" TEXT;
ALTER TABLE "Article" ADD COLUMN "centerId" TEXT;

-- AlterTable (LOG_NULLABLE): NULL = platform-level event (final state already)
ALTER TABLE "AuditLog" ADD COLUMN "centerId" TEXT;
ALTER TABLE "EmailMessage" ADD COLUMN "centerId" TEXT;
