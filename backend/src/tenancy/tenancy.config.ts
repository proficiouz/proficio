/**
 * Single source of truth for model tenancy classification (prompt §6.1).
 *
 * Introduced early in Phase 1 (ahead of the Phase 2 tenant core) so the
 * schema-coverage skeleton test (§5.9/§11.2) can already fail CI on any
 * unclassified model (invariant I12). Nothing imports this at runtime yet;
 * Phase 2 wires TenantService + the Prisma extension on top of it.
 *
 * DERIVED: model -> relation path to the nearest scoped ancestor.
 * Relation names verified against prisma/schema.prisma.
 */
export const TENANCY = {
  DIRECT_REQUIRED: [
    'Group',
    'StudentProfile',
    'MonthlyPointsArchive',
    'ParentStudent',
    'Attendance',
    'Payment',
    'PointsLog',
    'TestAttempt',
    'MockAttempt',
    'Notification',
    'VideoPurchase',
    'MockPurchase',
    'NewsEmailCampaign',
    'MockStagedMedia',
    'Setting',
  ],
  USER: ['User'],
  LIBRARY_NULLABLE: ['Test', 'MockExam', 'VideoLesson', 'Article'],
  LOG_NULLABLE: ['AuditLog', 'EmailMessage'],
  PLATFORM_ONLY: ['Teacher', 'GalleryImage'],
  GLOBAL: ['Center'],
  DERIVED: {
    TelegramLinkToken: 'user',
    RefreshToken: 'user',
    DesktopAuthCode: 'user',
    EmailToken: 'user',
    LoginEvent: 'user',
    Question: 'test',
    AntiCheatEvent: 'attempt',
    Answer: 'attempt',
    MockExamImport: 'exam',
    MockImportSourceMap: 'import.exam',
    MockImportReviewIssue: 'import.exam',
    MockSection: 'exam',
    MockQuestionGroup: 'section.exam',
    MockQuestion: 'group.section.exam',
    MockAnswer: 'attempt',
    MockCheatEvent: 'attempt',
  },
} as const;

export type TenancyClass =
  | 'DIRECT_REQUIRED'
  | 'USER'
  | 'LIBRARY_NULLABLE'
  | 'LOG_NULLABLE'
  | 'PLATFORM_ONLY'
  | 'GLOBAL'
  | 'DERIVED';

/** model name -> its tenancy class (exactly one per model, invariant I12) */
export const MODEL_TENANCY_CLASS: Record<string, TenancyClass> = (() => {
  const out: Record<string, TenancyClass> = {};
  for (const m of TENANCY.DIRECT_REQUIRED) out[m] = 'DIRECT_REQUIRED';
  for (const m of TENANCY.USER) out[m] = 'USER';
  for (const m of TENANCY.LIBRARY_NULLABLE) out[m] = 'LIBRARY_NULLABLE';
  for (const m of TENANCY.LOG_NULLABLE) out[m] = 'LOG_NULLABLE';
  for (const m of TENANCY.PLATFORM_ONLY) out[m] = 'PLATFORM_ONLY';
  for (const m of TENANCY.GLOBAL) out[m] = 'GLOBAL';
  for (const m of Object.keys(TENANCY.DERIVED)) out[m] = 'DERIVED';
  return out;
})();
