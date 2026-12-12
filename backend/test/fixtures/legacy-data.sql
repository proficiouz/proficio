-- Legacy fixture for the Phase 1 migration-upgrade test (prompt §5.8).
-- Load AFTER deploying up to migration 20261213000000_drop_user_phone and
-- BEFORE the multicenter migrations, against the pre-Phase-1 schema.
-- Minimal rows in every tenant-relevant table, users of every role, and two
-- students sharing one email local part (ali@) at different createdAt times
-- to exercise username deduplication (proficio.ali / proficio.ali2).
-- All fixture users share the password "Legacy123!" (bcrypt $2a$10$, verified
-- emails, active) so the upgrade test can log in as admin@legacy.test.

INSERT INTO "User" ("id", "name", "email", "emailVerifiedAt", "passwordHash", "role", "createdAt", "updatedAt") VALUES
  ('a0000000-0000-4000-8000-000000000001', 'Super Admin', 'superadmin@legacy.test', '2026-01-01T00:00:00Z', '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.', 'super_admin', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  ('a0000000-0000-4000-8000-000000000002', 'Legacy Admin', 'admin@legacy.test', '2026-01-01T00:00:00Z', '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.', 'admin', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  ('a0000000-0000-4000-8000-000000000003', 'Legacy Teacher', 'teacher@legacy.test', '2026-01-01T00:00:00Z', '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.', 'teacher', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
  ('a0000000-0000-4000-8000-000000000004', 'Ali Bekov', 'ali@gmail.com', '2026-01-01T00:00:00Z', '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.', 'student', '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z'),
  ('a0000000-0000-4000-8000-000000000005', 'Ali Rahimov', 'ali@mail.ru', '2026-01-01T00:00:00Z', '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.', 'student', '2026-01-03T00:00:00Z', '2026-01-03T00:00:00Z'),
  ('a0000000-0000-4000-8000-000000000006', 'Legacy Parent', 'parent@legacy.test', '2026-01-01T00:00:00Z', '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.', 'parent', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');

INSERT INTO "Group" ("id", "name", "teacherId") VALUES
  ('b0000000-0000-4000-8000-000000000001', 'Legacy A', 'a0000000-0000-4000-8000-000000000003');

INSERT INTO "StudentProfile" ("userId", "groupId", "isApproved", "currentPoints", "linkCode", "pointsPeriod") VALUES
  ('a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', true, 120, 'LEGACY01', '2026-12'),
  ('a0000000-0000-4000-8000-000000000005', 'b0000000-0000-4000-8000-000000000001', false, 100, 'LEGACY02', '2026-12');

INSERT INTO "ParentStudent" ("parentUserId", "studentId") VALUES
  ('a0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000004');

INSERT INTO "Attendance" ("id", "studentId", "groupId", "date", "state", "markedById", "updatedAt") VALUES
  ('c0000000-0000-4000-8000-000000000001', 'a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000001', '2026-12-01', 'present', 'a0000000-0000-4000-8000-000000000003', '2026-12-01T00:00:00Z');

INSERT INTO "Payment" ("id", "studentId", "month", "year", "state", "amount", "markedById", "updatedAt") VALUES
  ('c0000000-0000-4000-8000-000000000002', 'a0000000-0000-4000-8000-000000000004', 12, 2026, 'paid', 500000, 'a0000000-0000-4000-8000-000000000002', '2026-12-01T00:00:00Z');

INSERT INTO "PointsLog" ("id", "studentId", "change", "reason", "byUserId") VALUES
  ('c0000000-0000-4000-8000-000000000003', 'a0000000-0000-4000-8000-000000000004', 20, 'legacy points', 'a0000000-0000-4000-8000-000000000003');

INSERT INTO "MonthlyPointsArchive" ("id", "studentId", "year", "month", "points", "qualified") VALUES
  ('c0000000-0000-4000-8000-000000000004', 'a0000000-0000-4000-8000-000000000004', 2026, 11, 90, true);

INSERT INTO "Test" ("id", "type", "title", "isDemo", "isActive") VALUES
  ('b0000000-0000-4000-8000-000000000010', 'ielts', 'Legacy Demo Test', true, true),
  ('b0000000-0000-4000-8000-000000000011', 'multilevel', 'Legacy Normal Test', false, true);

INSERT INTO "Question" ("id", "testId", "section", "type", "prompt", "correctAnswer") VALUES
  ('b0000000-0000-4000-8000-000000000012', 'b0000000-0000-4000-8000-000000000010', 'reading', 'multiple_choice', 'Legacy question?', 'a');

INSERT INTO "TestAttempt" ("id", "studentId", "testId", "status", "questionOrder", "totalScore") VALUES
  ('c0000000-0000-4000-8000-000000000005', 'a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000010', 'completed', '[]'::jsonb, 5);

INSERT INTO "VideoLesson" ("id", "title", "price", "isFreeForApproved", "fileKey") VALUES
  ('b0000000-0000-4000-8000-000000000020', 'Legacy Video', 0, true, 'videos/legacy.mp4');

INSERT INTO "VideoPurchase" ("id", "userId", "videoId", "status", "updatedAt") VALUES
  ('c0000000-0000-4000-8000-000000000006', 'a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000020', 'purchased', '2026-12-01T00:00:00Z');

INSERT INTO "Article" ("id", "title", "body", "category", "tags", "authorId", "updatedAt") VALUES
  ('b0000000-0000-4000-8000-000000000030', 'Legacy News', 'Body text', 'news', '{}', 'a0000000-0000-4000-8000-000000000002', '2026-12-01T00:00:00Z');

INSERT INTO "Teacher" ("id", "name", "specialty", "updatedAt") VALUES
  ('b0000000-0000-4000-8000-000000000040', 'Legacy Marketing Teacher', 'IELTS', '2026-12-01T00:00:00Z');

INSERT INTO "GalleryImage" ("id", "imageKey", "label", "updatedAt") VALUES
  ('b0000000-0000-4000-8000-000000000041', 'gallery/legacy.jpg', 'Legacy', '2026-12-01T00:00:00Z');

INSERT INTO "Notification" ("id", "userId", "type", "text") VALUES
  ('c0000000-0000-4000-8000-000000000050', 'a0000000-0000-4000-8000-000000000004', 'points', 'Legacy notification');

INSERT INTO "NewsEmailCampaign" ("id", "articleId", "createdById", "status") VALUES
  ('b0000000-0000-4000-8000-000000000071', 'b0000000-0000-4000-8000-000000000030', 'a0000000-0000-4000-8000-000000000002', 'completed');

INSERT INTO "EmailMessage" ("id", "userId", "toEmail", "kind", "template", "subject", "status") VALUES
  ('c0000000-0000-4000-8000-000000000070', 'a0000000-0000-4000-8000-000000000004', 'ali@gmail.com', 'transactional', 'test', 'Legacy mail', 'sent');

INSERT INTO "AuditLog" ("id", "userId", "action", "entity", "entityId") VALUES
  ('c0000000-0000-4000-8000-000000000060', 'a0000000-0000-4000-8000-000000000002', 'legacy.action', 'user', 'a0000000-0000-4000-8000-000000000004'),
  ('c0000000-0000-4000-8000-000000000061', NULL, 'legacy.system', 'system', NULL);

INSERT INTO "Setting" ("key", "value") VALUES
  ('teacherPointLimit', '20'::jsonb),
  ('initialPoints', '100'::jsonb),
  ('monthlyFee', '250000'::jsonb),
  ('gameThreshold', '150'::jsonb),
  ('ieltsBandListening', '[[30, 8.0], [25, 7.0]]'::jsonb);

INSERT INTO "MockExam" ("id", "type", "title", "isPublished", "isDemo", "price", "updatedAt") VALUES
  ('b0000000-0000-4000-8000-000000000080', 'ielts_academic', 'Legacy Mock', true, true, 0, '2026-12-01T00:00:00Z');

INSERT INTO "MockAttempt" ("id", "examId", "studentId", "status", "mode") VALUES
  ('c0000000-0000-4000-8000-000000000081', 'b0000000-0000-4000-8000-000000000080', 'a0000000-0000-4000-8000-000000000004', 'completed', 'practice');

INSERT INTO "MockPurchase" ("id", "userId", "examId", "status", "updatedAt") VALUES
  ('c0000000-0000-4000-8000-000000000082', 'a0000000-0000-4000-8000-000000000004', 'b0000000-0000-4000-8000-000000000080', 'purchased', '2026-12-01T00:00:00Z');

INSERT INTO "MockStagedMedia" ("id", "ownerId", "storageKey", "fileName", "mimeType", "sizeBytes", "checksum", "kind", "expiresAt") VALUES
  ('c0000000-0000-4000-8000-000000000090', 'a0000000-0000-4000-8000-000000000003', 'mock/legacy.mp3', 'legacy.mp3', 'audio/mpeg', 123, 'abc123checksum', 'audio', '2027-01-01T00:00:00Z');
