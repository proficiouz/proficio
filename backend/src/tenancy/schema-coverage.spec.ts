import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDMMF } from '@prisma/internals';
import { beforeAll, describe, expect, it } from 'vitest';
import { DERIVED_TERMINAL_CLASS, MODEL_TENANCY_CLASS, TENANCY } from './tenancy.config';

/**
 * §11.2 schema-coverage test, parsed from Prisma DMMF
 * (`@prisma/internals` getDMMF on prisma/schema.prisma; dev-only dep,
 * version pinned to prisma 5.22 — keep them in lockstep).
 *
 * Checks: every Prisma model is classified in exactly one TENANCY bucket;
 * DIRECT_REQUIRED models carry a required `centerId`; USER/LIBRARY/LOG
 * models carry an optional `centerId`; PLATFORM_ONLY and DERIVED models
 * carry no `centerId` of their own. DERIVED paths resolve through real
 * FK-side relations. (Trigger presence is still text-checked against the
 * migration SQL — DMMF covers the datamodel only.)
 * An unclassified new model fails here (invariant I12).
 */
type DmmfModel = Awaited<ReturnType<typeof getDMMF>>['datamodel']['models'][number];

const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8');
const models = new Map<string, DmmfModel>();

beforeAll(async () => {
  const dmmf = await getDMMF({ datamodel: schema });
  for (const model of dmmf.datamodel.models) models.set(model.name, model);
});

function centerIdField(name: string) {
  return models.get(name)?.fields.find((f) => f.name === 'centerId');
}

describe('schema coverage (§11.2, DMMF)', () => {
  it('parses all models including the new Center', () => {
    expect(models.size).toBe(41); // 40 pre-existing + Center
    expect(models.has('Center')).toBe(true);
  });

  it('every model is classified exactly once', () => {
    const classified = Object.keys(MODEL_TENANCY_CLASS);
    expect(classified.length).toBe(models.size);
    for (const name of models.keys()) {
      expect(MODEL_TENANCY_CLASS[name], `unclassified model: ${name}`).toBeDefined();
    }
    // No bucket lists a model twice or a non-existent model.
    const all = [
      ...TENANCY.DIRECT_REQUIRED,
      ...TENANCY.USER,
      ...TENANCY.LIBRARY_NULLABLE,
      ...TENANCY.LOG_NULLABLE,
      ...TENANCY.PLATFORM_ONLY,
      ...TENANCY.GLOBAL,
      ...Object.keys(TENANCY.DERIVED),
    ];
    expect(new Set(all).size).toBe(all.length);
    for (const name of all) expect(models.has(name), `unknown model: ${name}`).toBe(true);
  });

  it('DIRECT_REQUIRED models have a required centerId', () => {
    for (const name of TENANCY.DIRECT_REQUIRED) {
      // Required String (not String?, no TEMP default since §6.10)
      const field = centerIdField(name);
      expect(field, name).toMatchObject({ kind: 'scalar', type: 'String', isRequired: true, isList: false });
    }
  });

  it('USER / LIBRARY / LOG models have an optional centerId', () => {
    for (const name of [...TENANCY.USER, ...TENANCY.LIBRARY_NULLABLE, ...TENANCY.LOG_NULLABLE]) {
      const field = centerIdField(name);
      expect(field, name).toMatchObject({ kind: 'scalar', type: 'String', isRequired: false });
    }
  });

  it('PLATFORM_ONLY and DERIVED models have no own centerId', () => {
    for (const name of [...TENANCY.PLATFORM_ONLY, ...Object.keys(TENANCY.DERIVED)]) {
      expect(centerIdField(name), name).toBeUndefined();
    }
  });
});

/** FK-side relations per model: field name -> target model.
 *  FK side = object field with relationFromFields (the @relation(fields:…) side). */
function parseRelations(): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>();
  for (const [name, model] of models) {
    const fields = new Map<string, string>();
    for (const f of model.fields) {
      if (f.kind === 'object' && f.relationFromFields && f.relationFromFields.length > 0) {
        fields.set(f.name, f.type);
      }
    }
    out.set(name, fields);
  }
  return out;
}

describe('schema coverage — DERIVED paths and triggers (Phase 2 §11.2)', () => {
  it('every DERIVED path resolves through real relations to its terminal class', () => {
    const relations = parseRelations();
    for (const [model, path] of Object.entries(TENANCY.DERIVED)) {
      let current = model;
      for (const segment of path.split('.')) {
        const target = relations.get(current)?.get(segment);
        expect(target, `${model}.${path}: missing relation ${segment} on ${current}`).toBeDefined();
        current = target as string;
      }
      expect(MODEL_TENANCY_CLASS[current], `${model} terminal`).toBe(DERIVED_TERMINAL_CLASS[model]);
    }
  });

  it('all 20 Appendix A.2 same-center triggers exist (Notification redefined strict in 0004)', () => {
    const sql = readFileSync(
      join(
        process.cwd(),
        'prisma/migrations/20261214000002_multicenter_constraints/migration.sql',
      ),
      'utf8',
    );
    const sql4 = readFileSync(
      join(
        process.cwd(),
        'prisma/migrations/20261214000004_multicenter_notification_trigger_strict/migration.sql',
      ),
      'utf8',
    );
    expect(sql.match(/CREATE TRIGGER/g)?.length).toBe(20);
    const expected: Array<[string, string, string, string, string, string]> = [
      // trigger, child, fk col, parent table, parent pk, lib
      ['trg_studentprofile_user_same_center', 'StudentProfile', 'userId', 'User', 'id', 'false'],
      ['trg_studentprofile_group_same_center', 'StudentProfile', 'groupId', 'Group', 'id', 'false'],
      ['trg_group_teacher_same_center', 'Group', 'teacherId', 'User', 'id', 'false'],
      ['trg_parentstudent_parent_same_center', 'ParentStudent', 'parentUserId', 'User', 'id', 'false'],
      ['trg_parentstudent_student_same_center', 'ParentStudent', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_attendance_student_same_center', 'Attendance', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_attendance_group_same_center', 'Attendance', 'groupId', 'Group', 'id', 'false'],
      ['trg_payment_student_same_center', 'Payment', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_pointslog_student_same_center', 'PointsLog', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_monthlyarchive_student_same_center', 'MonthlyPointsArchive', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_testattempt_student_same_center', 'TestAttempt', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_mockattempt_student_same_center', 'MockAttempt', 'studentId', 'StudentProfile', 'userId', 'false'],
      ['trg_videopurchase_user_same_center', 'VideoPurchase', 'userId', 'User', 'id', 'false'],
      ['trg_mockpurchase_user_same_center', 'MockPurchase', 'userId', 'User', 'id', 'false'],
      // A6: Notification exception removed — strict lib=false in migration 0004
      ['trg_notification_user_same_center', 'Notification', 'userId', 'User', 'id', 'false'],
      ['trg_testattempt_test_same_center', 'TestAttempt', 'testId', 'Test', 'id', 'true'],
      ['trg_mockattempt_exam_same_center', 'MockAttempt', 'examId', 'MockExam', 'id', 'true'],
      ['trg_videopurchase_video_same_center', 'VideoPurchase', 'videoId', 'VideoLesson', 'id', 'true'],
      ['trg_mockpurchase_exam_same_center', 'MockPurchase', 'examId', 'MockExam', 'id', 'true'],
      ['trg_newsemailcampaign_article_same_center', 'NewsEmailCampaign', 'articleId', 'Article', 'id', 'true'],
    ];
    for (const [name, child, col, parent, pk, lib] of expected) {
      // Notification trigger was dropped+recreated in 20261214000004 (A6);
      // its effective definition is the later migration.
      const source = name === 'trg_notification_user_same_center' ? sql4 : sql;
      expect(source, name).toContain(`CREATE TRIGGER "${name}"`);
      expect(source, `${name} child`).toContain(`ON "${child}"`);
      expect(source, `${name} args`).toContain(
        `pf_assert_same_center('${col}', '${parent}', '${pk}', '${lib}')`,
      );
    }
    expect(sql4).toContain('DROP TRIGGER IF EXISTS "trg_notification_user_same_center"');
  });
});
