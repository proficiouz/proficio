-- Email-only auth, step C (contract): drop the phone column for good.
-- Deploy only after step E has run cleanly in production for >=48-72h with
-- the email-only release live (rollback after this point = backup restore).
-- All refresh sessions are revoked: everyone signs in again with email,
-- so phone-only legacy sessions cannot persist past the cutover.

DELETE FROM "RefreshToken";

-- AlterTable (drops the "User_phone_key" unique index with the column)
ALTER TABLE "User" DROP COLUMN "phone";
