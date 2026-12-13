-- Phase 4 (§8.2): audit rows written by the platform owner while ACTING on
-- a center carry viaPlatform=true, so center admins / platform can tell
-- "done by the center itself" from "done by Proficio support".
ALTER TABLE "AuditLog" ADD COLUMN "viaPlatform" BOOLEAN NOT NULL DEFAULT false;
