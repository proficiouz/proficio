-- Email-only auth, step E (expand): email becomes the required identity.
-- HARD CUT pre-flight: every user must have an email before this runs.
--   SELECT count(*) FROM "User" WHERE email IS NULL;
--   SELECT lower(email), count(*) FROM "User" WHERE email IS NOT NULL GROUP BY 1 HAVING count(*) > 1;
-- Users without an email cannot be migrated automatically — an admin must set
-- and verify one for them first (admin user edit sends a verification mail).
-- The phone column is only made nullable here (step C drops it >=48h later),
-- so the previous release can still roll back after this step.

DO $$
DECLARE
  missing_count integer;
BEGIN
  SELECT count(*) INTO missing_count FROM "User" WHERE email IS NULL;
  IF missing_count > 0 THEN
    RAISE EXCEPTION 'email_only_auth: % user(s) have no email. Set and verify an email for every user before deploying this migration.', missing_count;
  END IF;
END $$;

-- Normalize stored addresses: login identity is case-insensitive.
UPDATE "User" SET email = lower(trim(email)) WHERE email IS NOT NULL;
UPDATE "User" SET "pendingEmail" = lower(trim("pendingEmail")) WHERE "pendingEmail" IS NOT NULL;

-- AlterTable (expand: old code still writes phone during the window)
ALTER TABLE "User" ALTER COLUMN "phone" DROP NOT NULL;

-- AlterTable
ALTER TABLE "User" ALTER COLUMN "email" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_pendingEmail_key" ON "User"("pendingEmail");
