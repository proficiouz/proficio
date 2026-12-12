-- Multi-center Phase 1, step 2/3 (backfill): data only, no constraints.
-- Every existing row belonged to the single pre-multi-center center, which
-- becomes Center #1 (fixed id, slug "proficio", prompt decision A4).
-- Platform library content (Test/MockExam/VideoLesson/Article) stays
-- centerId = NULL (decision D2). A verification DO block at the end raises
-- if anything required is still NULL, aborting the migration (fail closed).

-- 1. Center #1
INSERT INTO "Center" ("id", "slug", "name", "status", "timezone", "locale", "updatedAt")
VALUES ('00000000-0000-4000-8000-000000000001', 'proficio', 'Proficio', 'active', 'Asia/Tashkent', 'uz', now())
ON CONFLICT ("id") DO NOTHING;

-- 2. Users: non-super_admin -> Center #1 (super_admin stays NULL)
UPDATE "User" SET "centerId" = '00000000-0000-4000-8000-000000000001'
WHERE role <> 'super_admin' AND "centerId" IS NULL;

-- 3a. StudentProfile from its owning User, then fallback Center #1
UPDATE "StudentProfile" sp SET "centerId" = u."centerId"
FROM "User" u
WHERE u."id" = sp."userId" AND sp."centerId" IS NULL AND u."centerId" IS NOT NULL;
UPDATE "StudentProfile" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

-- 3b. Group from its teacher User (NULL teacher or platform teacher -> Center #1)
UPDATE "Group" g SET "centerId" = u."centerId"
FROM "User" u
WHERE u."id" = g."teacherId" AND g."centerId" IS NULL AND u."centerId" IS NOT NULL;
UPDATE "Group" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

-- 3c. Student-owned tables from StudentProfile (studentId = profile userId)
UPDATE "Attendance" t SET "centerId" = sp."centerId"
FROM "StudentProfile" sp
WHERE sp."userId" = t."studentId" AND t."centerId" IS NULL;
UPDATE "Attendance" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "Payment" t SET "centerId" = sp."centerId"
FROM "StudentProfile" sp
WHERE sp."userId" = t."studentId" AND t."centerId" IS NULL;
UPDATE "Payment" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "PointsLog" t SET "centerId" = sp."centerId"
FROM "StudentProfile" sp
WHERE sp."userId" = t."studentId" AND t."centerId" IS NULL;
UPDATE "PointsLog" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "MonthlyPointsArchive" t SET "centerId" = sp."centerId"
FROM "StudentProfile" sp
WHERE sp."userId" = t."studentId" AND t."centerId" IS NULL;
UPDATE "MonthlyPointsArchive" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "TestAttempt" t SET "centerId" = sp."centerId"
FROM "StudentProfile" sp
WHERE sp."userId" = t."studentId" AND t."centerId" IS NULL;
UPDATE "TestAttempt" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "MockAttempt" t SET "centerId" = sp."centerId"
FROM "StudentProfile" sp
WHERE sp."userId" = t."studentId" AND t."centerId" IS NULL;
UPDATE "MockAttempt" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

-- 3d. ParentStudent from the parent User
UPDATE "ParentStudent" t SET "centerId" = u."centerId"
FROM "User" u
WHERE u."id" = t."parentUserId" AND t."centerId" IS NULL AND u."centerId" IS NOT NULL;
UPDATE "ParentStudent" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

-- 3e. User-owned tables from User
UPDATE "Notification" t SET "centerId" = u."centerId"
FROM "User" u
WHERE u."id" = t."userId" AND t."centerId" IS NULL AND u."centerId" IS NOT NULL;
UPDATE "Notification" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "VideoPurchase" t SET "centerId" = u."centerId"
FROM "User" u
WHERE u."id" = t."userId" AND t."centerId" IS NULL AND u."centerId" IS NOT NULL;
UPDATE "VideoPurchase" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

UPDATE "MockPurchase" t SET "centerId" = u."centerId"
FROM "User" u
WHERE u."id" = t."userId" AND t."centerId" IS NULL AND u."centerId" IS NOT NULL;
UPDATE "MockPurchase" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

-- 3f. Everything pre-multi-center was Center #1's: campaigns, staged media,
-- and ALL existing audit/email log rows (prompt §5.6 step 5).
UPDATE "NewsEmailCampaign" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;
UPDATE "MockStagedMedia" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;
UPDATE "AuditLog" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;
UPDATE "EmailMessage" SET "centerId" = '00000000-0000-4000-8000-000000000001' WHERE "centerId" IS NULL;

-- 4. LIBRARY tables (Test/MockExam/VideoLesson/Article) intentionally stay
--    centerId = NULL — they become the platform library (decision D2).

-- 6. Setting: the existing global rows become the Center #1 rows in place
--    (fresh surrogate id + centerId). In-place update is required here: an
--    insert-copy would duplicate the still-current old PK on "key" (the PK
--    swap to "id" happens in step 3). End state matches the prompt: exactly
--    one Center #1 row per existing key, values preserved, new uuid.
UPDATE "Setting"
SET "id" = gen_random_uuid()::text,
    "centerId" = '00000000-0000-4000-8000-000000000001'
WHERE "centerId" IS NULL;

-- 7. Username for every user: <slug>.<sanitized email local part>
--    (super_admin -> platform.<local>), max 32 chars, duplicates get a
--    numeric suffix in (createdAt, id) order. Login-by-email is unaffected.
WITH computed AS (
    SELECT
        "id",
        "createdAt",
        LEFT(
            (CASE WHEN role = 'super_admin' THEN 'platform.' ELSE 'proficio.' END
             || COALESCE(
                    NULLIF(
                        regexp_replace(split_part(lower(COALESCE(email, '')), '@', 1), '[^a-z0-9._-]', '', 'g'),
                        ''
                    ),
                    'user')),
            32
        ) AS base
    FROM "User"
),
numbered AS (
    SELECT
        "id",
        base,
        row_number() OVER (PARTITION BY base ORDER BY "createdAt", "id") AS rn
    FROM computed
)
UPDATE "User" u
SET "username" = CASE
    WHEN n.rn = 1 THEN n.base
    ELSE LEFT(n.base, 32 - length(n.rn::text)) || n.rn::text
END
FROM numbered n
WHERE n."id" = u."id";

-- 8. Verification: raise (aborting this migration) if anything required is
--    still NULL or usernames collide. Mirrors 20261212000000_email_only_auth.
DO $$
DECLARE
    bad_count integer;
    dup_count integer;
    tbl text;
BEGIN
    SELECT count(*) INTO bad_count FROM "User"
    WHERE role <> 'super_admin' AND "centerId" IS NULL;
    IF bad_count > 0 THEN
        RAISE EXCEPTION 'multicenter_backfill: % non-super_admin user(s) have NULL centerId', bad_count;
    END IF;

    SELECT count(*) INTO bad_count FROM "User" WHERE "username" IS NULL;
    IF bad_count > 0 THEN
        RAISE EXCEPTION 'multicenter_backfill: % user(s) have NULL username', bad_count;
    END IF;

    SELECT count(*) INTO dup_count FROM (
        SELECT "username" FROM "User" GROUP BY "username" HAVING count(*) > 1
    ) d;
    IF dup_count > 0 THEN
        RAISE EXCEPTION 'multicenter_backfill: % duplicate username(s)', dup_count;
    END IF;

    FOREACH tbl IN ARRAY ARRAY[
        'Group', 'StudentProfile', 'MonthlyPointsArchive', 'ParentStudent',
        'Attendance', 'Payment', 'PointsLog', 'TestAttempt', 'MockAttempt',
        'Notification', 'VideoPurchase', 'MockPurchase', 'NewsEmailCampaign',
        'MockStagedMedia', 'Setting'
    ] LOOP
        EXECUTE format('SELECT count(*) FROM %I WHERE "centerId" IS NULL', tbl) INTO bad_count;
        IF bad_count > 0 THEN
            RAISE EXCEPTION 'multicenter_backfill: % DIRECT_REQUIRED row(s) in % have NULL centerId', bad_count, tbl;
        END IF;
    END LOOP;

    SELECT count(*) INTO bad_count FROM "Setting" WHERE "id" IS NULL;
    IF bad_count > 0 THEN
        RAISE EXCEPTION 'multicenter_backfill: % Setting row(s) have NULL id', bad_count;
    END IF;
END $$;
