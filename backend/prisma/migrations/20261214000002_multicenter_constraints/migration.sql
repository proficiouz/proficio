-- Multi-center Phase 1, step 3/3 (contract): NOT NULL, FKs, uniques, indexes,
-- CHECKs, Setting PK swap, TEMP defaults, and same-center DB triggers.
-- After this migration the schema matches prisma/schema.prisma exactly
-- (CHECKs/triggers are intentionally not modelled in Prisma — Prisma does
-- not diff them, so there is no drift).
-- TEMP-PHASE1 defaults below are removed in Phase 2 (§6.10).

-- Setting PK swap: surrogate id becomes the primary key (backfill assigned ids)
ALTER TABLE "Setting" DROP CONSTRAINT "Setting_pkey",
ADD CONSTRAINT "Setting_pkey" PRIMARY KEY ("id");

-- NOT NULL + TEMP default for DIRECT_REQUIRED centerId columns

ALTER TABLE "Group" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "StudentProfile" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "MonthlyPointsArchive" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "ParentStudent" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "Attendance" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "Payment" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "PointsLog" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "TestAttempt" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "MockAttempt" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "Notification" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "VideoPurchase" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "MockPurchase" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "NewsEmailCampaign" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "MockStagedMedia" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "Setting" ALTER COLUMN "centerId" SET NOT NULL,
ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';

-- User.centerId stays nullable (NULL iff super_admin) but gets the TEMP default
ALTER TABLE "User" ALTER COLUMN "centerId" SET DEFAULT '00000000-0000-4000-8000-000000000001';
ALTER TABLE "User" ALTER COLUMN "username" SET NOT NULL;

-- Uniques (Prisma default index names)
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "Setting_centerId_key_key" ON "Setting"("centerId", "key");

-- Indexes (centerId-prefixed hot paths; plain centerId where no prefix covers it)

CREATE INDEX "User_centerId_role_idx" ON "User"("centerId", "role");
CREATE INDEX "EmailMessage_centerId_idx" ON "EmailMessage"("centerId");
CREATE INDEX "NewsEmailCampaign_centerId_idx" ON "NewsEmailCampaign"("centerId");
CREATE INDEX "StudentProfile_centerId_groupId_idx" ON "StudentProfile"("centerId", "groupId");
CREATE INDEX "MonthlyPointsArchive_centerId_idx" ON "MonthlyPointsArchive"("centerId");
CREATE INDEX "ParentStudent_centerId_idx" ON "ParentStudent"("centerId");
CREATE INDEX "Group_centerId_idx" ON "Group"("centerId");
CREATE INDEX "Attendance_centerId_groupId_date_idx" ON "Attendance"("centerId", "groupId", "date");
CREATE INDEX "Payment_centerId_year_month_idx" ON "Payment"("centerId", "year", "month");
CREATE INDEX "PointsLog_centerId_studentId_idx" ON "PointsLog"("centerId", "studentId");
CREATE INDEX "Test_centerId_idx" ON "Test"("centerId");
CREATE INDEX "TestAttempt_centerId_status_idx" ON "TestAttempt"("centerId", "status");
CREATE INDEX "VideoLesson_centerId_idx" ON "VideoLesson"("centerId");
CREATE INDEX "VideoPurchase_centerId_idx" ON "VideoPurchase"("centerId");
CREATE INDEX "Article_centerId_idx" ON "Article"("centerId");
CREATE INDEX "Notification_centerId_userId_read_idx" ON "Notification"("centerId", "userId", "read");
CREATE INDEX "AuditLog_centerId_idx" ON "AuditLog"("centerId");
CREATE INDEX "MockExam_centerId_idx" ON "MockExam"("centerId");
CREATE INDEX "MockStagedMedia_centerId_idx" ON "MockStagedMedia"("centerId");
CREATE INDEX "MockPurchase_centerId_idx" ON "MockPurchase"("centerId");
CREATE INDEX "MockAttempt_centerId_status_idx" ON "MockAttempt"("centerId", "status");

-- Foreign keys to Center (RESTRICT: a center with rows cannot be deleted)
ALTER TABLE "User" ADD CONSTRAINT "User_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "EmailMessage" ADD CONSTRAINT "EmailMessage_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "NewsEmailCampaign" ADD CONSTRAINT "NewsEmailCampaign_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MonthlyPointsArchive" ADD CONSTRAINT "MonthlyPointsArchive_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ParentStudent" ADD CONSTRAINT "ParentStudent_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Group" ADD CONSTRAINT "Group_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PointsLog" ADD CONSTRAINT "PointsLog_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Test" ADD CONSTRAINT "Test_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TestAttempt" ADD CONSTRAINT "TestAttempt_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VideoLesson" ADD CONSTRAINT "VideoLesson_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "VideoPurchase" ADD CONSTRAINT "VideoPurchase_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Article" ADD CONSTRAINT "Article_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Setting" ADD CONSTRAINT "Setting_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MockExam" ADD CONSTRAINT "MockExam_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MockStagedMedia" ADD CONSTRAINT "MockStagedMedia_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MockPurchase" ADD CONSTRAINT "MockPurchase_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "MockAttempt" ADD CONSTRAINT "MockAttempt_centerId_fkey" FOREIGN KEY ("centerId") REFERENCES "Center"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (not modelled in Prisma schema)
ALTER TABLE "Center" ADD CONSTRAINT "Center_slug_format_check"
    CHECK ("slug" ~ '^[a-z0-9]{3,12}$');

ALTER TABLE "User" ADD CONSTRAINT "User_center_super_admin_check"
    CHECK ((role = 'super_admin') = ("centerId" IS NULL));

ALTER TABLE "User" ADD CONSTRAINT "User_username_format_check"
    CHECK ("username" = lower("username") AND "username" ~ '^[a-z0-9][a-z0-9._-]{2,31}$');

-- A9: demo content may only live on platform-library rows
ALTER TABLE "Test" ADD CONSTRAINT "Test_no_center_demo_check"
    CHECK (NOT ("isDemo" AND "centerId" IS NOT NULL));
ALTER TABLE "MockExam" ADD CONSTRAINT "MockExam_no_center_demo_check"
    CHECK (NOT ("isDemo" AND "centerId" IS NOT NULL));

-- Same-center enforcement: one generic trigger function (prompt §5.5).
-- Args: child FK column, parent table, parent PK column, lib_ok
-- (parent may be a platform-library row with centerId NULL).
CREATE OR REPLACE FUNCTION pf_assert_same_center() RETURNS trigger AS $$
DECLARE
  fk_col     text    := TG_ARGV[0];
  parent_tbl text    := TG_ARGV[1];
  parent_pk  text    := TG_ARGV[2];
  lib_ok     boolean := CASE
    WHEN COALESCE(array_length(TG_ARGV, 1), 0) >= 4 THEN COALESCE(TG_ARGV[3], 'false')::boolean
    ELSE false
  END;
  fk_val text; child_center text; parent_center text; found boolean;
BEGIN
  fk_val := to_jsonb(NEW) ->> fk_col;
  IF fk_val IS NULL THEN RETURN NEW; END IF;
  child_center := to_jsonb(NEW) ->> 'centerId';
  EXECUTE format('SELECT true, "centerId" FROM %I WHERE %I = $1', parent_tbl, parent_pk)
    INTO found, parent_center USING fk_val;
  IF found IS NOT TRUE THEN RETURN NEW; END IF;
  IF parent_center IS NULL AND lib_ok THEN RETURN NEW; END IF;
  IF parent_center IS DISTINCT FROM child_center THEN
    RAISE EXCEPTION 'cross-center reference: %.% -> %', TG_TABLE_NAME, fk_col, parent_tbl
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE TRIGGER "trg_studentprofile_user_same_center"
    BEFORE INSERT OR UPDATE OF "userId", "centerId" ON "StudentProfile"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('userId', 'User', 'id', 'false');
CREATE TRIGGER "trg_studentprofile_group_same_center"
    BEFORE INSERT OR UPDATE OF "groupId", "centerId" ON "StudentProfile"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('groupId', 'Group', 'id', 'false');
CREATE TRIGGER "trg_group_teacher_same_center"
    BEFORE INSERT OR UPDATE OF "teacherId", "centerId" ON "Group"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('teacherId', 'User', 'id', 'false');
CREATE TRIGGER "trg_parentstudent_parent_same_center"
    BEFORE INSERT OR UPDATE OF "parentUserId", "centerId" ON "ParentStudent"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('parentUserId', 'User', 'id', 'false');
CREATE TRIGGER "trg_parentstudent_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "ParentStudent"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_attendance_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "Attendance"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_attendance_group_same_center"
    BEFORE INSERT OR UPDATE OF "groupId", "centerId" ON "Attendance"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('groupId', 'Group', 'id', 'false');
CREATE TRIGGER "trg_payment_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "Payment"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_pointslog_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "PointsLog"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_monthlyarchive_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "MonthlyPointsArchive"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_testattempt_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "TestAttempt"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_mockattempt_student_same_center"
    BEFORE INSERT OR UPDATE OF "studentId", "centerId" ON "MockAttempt"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('studentId', 'StudentProfile', 'userId', 'false');
CREATE TRIGGER "trg_videopurchase_user_same_center"
    BEFORE INSERT OR UPDATE OF "userId", "centerId" ON "VideoPurchase"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('userId', 'User', 'id', 'false');
CREATE TRIGGER "trg_mockpurchase_user_same_center"
    BEFORE INSERT OR UPDATE OF "userId", "centerId" ON "MockPurchase"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('userId', 'User', 'id', 'false');
-- DISCREPANCY (Phase 1): Appendix A.2 lists Notification.userId lib=no, but
-- Notification.centerId is NOT NULL (DIRECT_REQUIRED) while the platform
-- super_admin's centerId is NULL — so a notification TO super_admin (e.g.
-- broadcast audience "all", which includes every active user) could never
-- be inserted, breaking existing behavior Phase 1 must preserve. lib_ok=true
-- here means only: a NULL-center parent (super_admin, per the CHECK above)
-- may receive a notification in any center. Phase 2 scopes broadcast
-- audiences to the caller's center, after which this exception is inert.
CREATE TRIGGER "trg_notification_user_same_center"
    BEFORE INSERT OR UPDATE OF "userId", "centerId" ON "Notification"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('userId', 'User', 'id', 'true');
CREATE TRIGGER "trg_testattempt_test_same_center"
    BEFORE INSERT OR UPDATE OF "testId", "centerId" ON "TestAttempt"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('testId', 'Test', 'id', 'true');
CREATE TRIGGER "trg_mockattempt_exam_same_center"
    BEFORE INSERT OR UPDATE OF "examId", "centerId" ON "MockAttempt"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('examId', 'MockExam', 'id', 'true');
CREATE TRIGGER "trg_videopurchase_video_same_center"
    BEFORE INSERT OR UPDATE OF "videoId", "centerId" ON "VideoPurchase"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('videoId', 'VideoLesson', 'id', 'true');
CREATE TRIGGER "trg_mockpurchase_exam_same_center"
    BEFORE INSERT OR UPDATE OF "examId", "centerId" ON "MockPurchase"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('examId', 'MockExam', 'id', 'true');
CREATE TRIGGER "trg_newsemailcampaign_article_same_center"
    BEFORE INSERT OR UPDATE OF "articleId", "centerId" ON "NewsEmailCampaign"
    FOR EACH ROW EXECUTE FUNCTION pf_assert_same_center('articleId', 'Article', 'id', 'true');
