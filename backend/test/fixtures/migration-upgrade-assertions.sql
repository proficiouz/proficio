-- Assertions for the Phase 1 migration-upgrade test (prompt §5.8).
-- Run with ON_ERROR_STOP=1 AFTER the multicenter migrations have been
-- applied on top of legacy-data.sql. Any failed expectation raises and
-- fails the CI job. Expected ids/counts mirror legacy-data.sql exactly.

DO $$
DECLARE
    n integer;
    tbl text;
BEGIN
    -- Center #1 exists with the fixed id/slug
    SELECT count(*) INTO n FROM "Center"
    WHERE "id" = '00000000-0000-4000-8000-000000000001' AND "slug" = 'proficio';
    IF n <> 1 THEN RAISE EXCEPTION 'assert: Center #1 count % <> 1', n; END IF;

    -- Counts preserved (no rows lost or duplicated by the backfill)
    SELECT count(*) INTO n FROM "User";                    IF n <> 6 THEN RAISE EXCEPTION 'assert: User count % <> 6', n; END IF;
    SELECT count(*) INTO n FROM "Group";                   IF n <> 1 THEN RAISE EXCEPTION 'assert: Group count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "StudentProfile";          IF n <> 2 THEN RAISE EXCEPTION 'assert: StudentProfile count % <> 2', n; END IF;
    SELECT count(*) INTO n FROM "ParentStudent";           IF n <> 1 THEN RAISE EXCEPTION 'assert: ParentStudent count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "Attendance";              IF n <> 1 THEN RAISE EXCEPTION 'assert: Attendance count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "Payment";                 IF n <> 1 THEN RAISE EXCEPTION 'assert: Payment count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "PointsLog";               IF n <> 1 THEN RAISE EXCEPTION 'assert: PointsLog count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "MonthlyPointsArchive";    IF n <> 1 THEN RAISE EXCEPTION 'assert: MonthlyPointsArchive count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "TestAttempt";             IF n <> 1 THEN RAISE EXCEPTION 'assert: TestAttempt count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "MockAttempt";             IF n <> 1 THEN RAISE EXCEPTION 'assert: MockAttempt count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "VideoPurchase";           IF n <> 1 THEN RAISE EXCEPTION 'assert: VideoPurchase count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "MockPurchase";            IF n <> 1 THEN RAISE EXCEPTION 'assert: MockPurchase count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "Notification";            IF n <> 1 THEN RAISE EXCEPTION 'assert: Notification count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "AuditLog";                IF n <> 2 THEN RAISE EXCEPTION 'assert: AuditLog count % <> 2', n; END IF;
    SELECT count(*) INTO n FROM "EmailMessage";            IF n <> 1 THEN RAISE EXCEPTION 'assert: EmailMessage count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "NewsEmailCampaign";       IF n <> 1 THEN RAISE EXCEPTION 'assert: NewsEmailCampaign count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "MockStagedMedia";         IF n <> 1 THEN RAISE EXCEPTION 'assert: MockStagedMedia count % <> 1', n; END IF;
    SELECT count(*) INTO n FROM "Test";                    IF n <> 2 THEN RAISE EXCEPTION 'assert: Test count % <> 2', n; END IF;
    SELECT count(*) INTO n FROM "MockExam";                IF n <> 1 THEN RAISE EXCEPTION 'assert: MockExam count % <> 1', n; END IF;

    -- Users: super_admin is the only NULL-center user; everyone else Center #1
    SELECT count(*) INTO n FROM "User" WHERE role = 'super_admin' AND "centerId" IS NOT NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: super_admin must have NULL centerId'; END IF;
    SELECT count(*) INTO n FROM "User"
    WHERE role <> 'super_admin' AND "centerId" <> '00000000-0000-4000-8000-000000000001';
    IF n <> 0 THEN RAISE EXCEPTION 'assert: non-super users must all be Center #1'; END IF;

    -- Usernames: generated, deduplicated by (createdAt, id)
    SELECT "username" INTO tbl FROM "User" WHERE email = 'superadmin@legacy.test';
    IF tbl <> 'platform.superadmin' THEN RAISE EXCEPTION 'assert: superadmin username %', tbl; END IF;
    SELECT "username" INTO tbl FROM "User" WHERE email = 'ali@gmail.com';
    IF tbl <> 'proficio.ali' THEN RAISE EXCEPTION 'assert: ali@gmail username %', tbl; END IF;
    SELECT "username" INTO tbl FROM "User" WHERE email = 'ali@mail.ru';
    IF tbl <> 'proficio.ali2' THEN RAISE EXCEPTION 'assert: ali@mail.ru username %', tbl; END IF;
    SELECT count(*) INTO n FROM "User" WHERE "username" IS NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: NULL usernames remain'; END IF;

    -- DIRECT_REQUIRED tables: no NULL centerId anywhere
    FOREACH tbl IN ARRAY ARRAY[
        'Group', 'StudentProfile', 'MonthlyPointsArchive', 'ParentStudent',
        'Attendance', 'Payment', 'PointsLog', 'TestAttempt', 'MockAttempt',
        'Notification', 'VideoPurchase', 'MockPurchase', 'NewsEmailCampaign',
        'MockStagedMedia', 'Setting'
    ] LOOP
        EXECUTE format('SELECT count(*) FROM %I WHERE "centerId" IS NULL', tbl) INTO n;
        IF n <> 0 THEN RAISE EXCEPTION 'assert: % has % NULL-centerId rows', tbl, n; END IF;
    END LOOP;

    -- Library stays platform (NULL); logs all belonged to Center #1
    SELECT count(*) INTO n FROM "Test" WHERE "centerId" IS NOT NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: Test library rows must stay NULL'; END IF;
    SELECT count(*) INTO n FROM "MockExam" WHERE "centerId" IS NOT NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: MockExam library rows must stay NULL'; END IF;
    SELECT count(*) INTO n FROM "VideoLesson" WHERE "centerId" IS NOT NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: VideoLesson rows must stay NULL'; END IF;
    SELECT count(*) INTO n FROM "Article" WHERE "centerId" IS NOT NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: Article rows must stay NULL'; END IF;
    SELECT count(*) INTO n FROM "AuditLog"
    WHERE "centerId" <> '00000000-0000-4000-8000-000000000001';
    IF n <> 0 THEN RAISE EXCEPTION 'assert: legacy AuditLog rows must be Center #1'; END IF;
    SELECT count(*) INTO n FROM "EmailMessage"
    WHERE "centerId" <> '00000000-0000-4000-8000-000000000001';
    IF n <> 0 THEN RAISE EXCEPTION 'assert: legacy EmailMessage rows must be Center #1'; END IF;

    -- Settings: Center #1 rows exist with surrogate ids, values preserved
    SELECT count(*) INTO n FROM "Setting"
    WHERE "centerId" = '00000000-0000-4000-8000-000000000001';
    IF n <> 5 THEN RAISE EXCEPTION 'assert: Center #1 Setting rows % <> 5', n; END IF;
    SELECT count(*) INTO n FROM "Setting" WHERE "id" IS NULL;
    IF n <> 0 THEN RAISE EXCEPTION 'assert: Setting rows without id remain'; END IF;
    SELECT "value"::text INTO tbl FROM "Setting" WHERE "key" = 'monthlyFee';
    IF tbl <> '250000' THEN RAISE EXCEPTION 'assert: monthlyFee value % <> 250000', tbl; END IF;
END $$;

-- Cross-center trigger test (§5.8): an Attendance row whose centerId differs
-- from its student's center must be rejected by the DB (SQLSTATE 23514),
-- even though it bypasses application code entirely.
INSERT INTO "Center" ("id", "slug", "name", "status", "updatedAt")
VALUES ('00000000-0000-4000-8000-000000000099', 'testcenter', 'Test Center', 'active', now())
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "User" ("id", "name", "centerId", "username", "email", "emailVerifiedAt", "passwordHash", "role", "updatedAt")
VALUES ('a0000000-0000-4000-8000-000000000099', 'Bob B', '00000000-0000-4000-8000-000000000099',
        'testcenter.bob', 'bob@testcenter.test', now(), 'x', 'student', now())
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "StudentProfile" ("userId", "centerId", "linkCode")
VALUES ('a0000000-0000-4000-8000-000000000099', '00000000-0000-4000-8000-000000000099', 'TEST99AA')
ON CONFLICT ("userId") DO NOTHING;

DO $$
DECLARE
    rejected boolean := false;
BEGIN
    BEGIN
        INSERT INTO "Attendance" ("id", "centerId", "studentId", "groupId", "date", "state", "markedById", "updatedAt")
        VALUES ('c0000000-0000-4000-8000-000000000099',
                '00000000-0000-4000-8000-000000000001',
                'a0000000-0000-4000-8000-000000000099',
                'b0000000-0000-4000-8000-000000000001',
                '2026-12-02', 'present',
                'a0000000-0000-4000-8000-000000000003', now());
    EXCEPTION WHEN check_violation THEN
        rejected := true;
    END;
    IF NOT rejected THEN
        RAISE EXCEPTION 'assert: cross-center Attendance insert was NOT rejected by trigger';
    END IF;
END $$;

-- A6 strict Notification trigger (migration 20261214000004): a Center #1
-- notification FOR the platform super_admin (NULL center) must be rejected
-- (Appendix A.2 lib=false). No app flow targets super_admin recipients.
DO $$
DECLARE
    rejected boolean := false;
BEGIN
    BEGIN
        INSERT INTO "Notification" ("id", "centerId", "userId", "type", "text")
        VALUES ('c0000000-0000-4000-8000-000000000098',
                '00000000-0000-4000-8000-000000000001',
                'a0000000-0000-4000-8000-000000000001',
                'announcement', 'platform notification control');
    EXCEPTION WHEN check_violation THEN
        rejected := true;
    END;
    IF NOT rejected THEN
        RAISE EXCEPTION 'assert: Notification for NULL-center user was NOT rejected by trigger';
    END IF;
END $$;
