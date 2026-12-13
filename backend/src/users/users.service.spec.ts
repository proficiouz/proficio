import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { IdentityService } from '../auth/identity.service';
import { TenantService } from '../tenancy/tenant.service';
import { UsersService } from './users.service';

const CENTER_ID = '00000000-0000-4000-8000-000000000001';
const TEACHER_ID = 'teacher-1';
const MATH_GROUP = { id: 'group-math', name: 'Math', teacherId: TEACHER_ID };

const teacher = { id: TEACHER_ID, role: 'teacher' } as never;
const admin = { id: 'admin-1', role: 'admin' } as never;

function makeService(
  opts: {
    globalUsers?: Array<Record<string, unknown>>;
    parentLinks?: Array<Record<string, unknown>>;
    profiles?: Array<Record<string, unknown>>;
  } = {},
) {
  const prisma = {
    center: { findUnique: vi.fn().mockResolvedValue({ slug: 'proficio' }) },
    user: {
      findMany: vi.fn().mockResolvedValue(opts.globalUsers ?? []),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    group: {
      findMany: vi.fn().mockResolvedValue([MATH_GROUP]),
      create: vi.fn(),
    },
    parentStudent: {
      findMany: vi.fn().mockResolvedValue(opts.parentLinks ?? []),
      create: vi.fn(),
      upsert: vi.fn(),
    },
    studentProfile: {
      findMany: vi.fn().mockResolvedValue(opts.profiles ?? []),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    pointsLog: { create: vi.fn() },
    $transaction: vi.fn(),
  };
  const tenant = new TenantService();
  const service = new UsersService(
    prisma as never,
    { log: vi.fn().mockResolvedValue(undefined) } as never,
    {} as never, // AccessService (bulk group checks are inline)
    { getNumber: vi.fn().mockResolvedValue(0) } as never,
    {} as never, // MailService
    {} as never, // EmailTokenService
    tenant,
    new IdentityService(prisma as never, tenant),
  );
  const run = <T>(fn: () => Promise<T>): Promise<T> => tenant.runInCenter(CENTER_ID, fn);
  return { service, prisma, run };
}

/** proficio.alik + suffixes 2..99 — every generated candidate for the name is taken. */
function exhaustedAliUsers() {
  const base = 'proficio.alik';
  const usernames = [
    base,
    ...Array.from({ length: 98 }, (_, i) => {
      const suffix = String(i + 2);
      return base.slice(0, 32 - suffix.length) + suffix;
    }),
  ];
  return usernames.map((username, i) => ({
    id: `existing-${i}`,
    email: null,
    pendingEmail: null,
    username,
    role: 'student',
    centerId: CENTER_ID,
  }));
}

describe('UsersService.bulkCreate teacher lone-parent guard', () => {
  it('teacher standalone parent row (no parentKey) -> per-row dry-run error', async () => {
    const { service, run } = makeService();
    const result: any = await run(() =>
      service.bulkCreate(teacher, {
        rows: [{ name: 'Lone Parentov', role: 'parent' }],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      { index: 0, message: "Ota-ona kamida bitta o'quvchiga bog'lanishi kerak" },
    ]);
  });

  it('teacher standalone parent commit -> BULK_VALIDATION_FAILED, nothing created', async () => {
    const { service, prisma, run } = makeService();
    await expect(
      run(() =>
        service.bulkCreate(teacher, {
          rows: [{ name: 'Lone Parentov', role: 'parent' }],
          dryRun: false,
        } as never),
      ),
    ).rejects.toMatchObject({ code: 'BULK_VALIDATION_FAILED' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('admin standalone parent row stays valid (admin path unchanged)', async () => {
    const { service, run } = makeService();
    const result: any = await run(() =>
      service.bulkCreate(admin, {
        rows: [{ name: 'Lone Parentov', role: 'parent' }],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('teacher parent linked via parentKey to a payload student -> valid', async () => {
    const { service, run } = makeService();
    const result: any = await run(() =>
      service.bulkCreate(teacher, {
        rows: [
          { name: 'Ali Karimov', role: 'student', group: 'Math', parentKey: 'p1' },
          { name: 'Vali Karimov', role: 'parent', parentKey: 'p1' },
        ],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('teacher parentKey parent with no student using the key -> per-row error', async () => {
    const { service, run } = makeService();
    const result: any = await run(() =>
      service.bulkCreate(teacher, {
        rows: [
          { name: 'Vali Karimov', role: 'parent', parentKey: 'p1' },
          { name: 'Ali Karimov', role: 'student', group: 'Math' },
        ],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual({
      index: 0,
      message: "Ota-ona kamida bitta o'quvchiga bog'lanishi kerak",
    });
  });

  it('teacher parent row is not linked by a student parentName alone', async () => {
    const { service, run } = makeService();
    const result: any = await run(() =>
      service.bulkCreate(teacher, {
        rows: [
          { name: 'Vali Karimov', role: 'parent' },
          { name: 'Ali Karimov', role: 'student', group: 'Math', parentName: 'Vali Karimov' },
        ],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual({
      index: 0,
      message: "Ota-ona kamida bitta o'quvchiga bog'lanishi kerak",
    });
  });

  it('teacher reused parent with an existing viewable child -> valid standalone', async () => {
    const { service, run } = makeService({
      globalUsers: [
        {
          id: 'parent-existing',
          email: null,
          pendingEmail: null,
          username: 'proficio.valik',
          role: 'parent',
          centerId: CENTER_ID,
        },
      ],
      parentLinks: [{ parentUserId: 'parent-existing', studentId: 'student-existing' }],
      profiles: [{ userId: 'student-existing', group: { teacherId: TEACHER_ID } }],
    });
    const result: any = await run(() =>
      service.bulkCreate(teacher, {
        rows: [{ name: 'Vali Karimov', role: 'parent' }],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(true);
    expect(result.errors).toEqual([]);
  });

  it('teacher reused parent whose existing child is in another teacher group -> error', async () => {
    const { service, run } = makeService({
      globalUsers: [
        {
          id: 'parent-existing',
          email: null,
          pendingEmail: null,
          username: 'proficio.valik',
          role: 'parent',
          centerId: CENTER_ID,
        },
      ],
      parentLinks: [{ parentUserId: 'parent-existing', studentId: 'student-existing' }],
      profiles: [{ userId: 'student-existing', group: { teacherId: 'someone-else' } }],
    });
    const result: any = await run(() =>
      service.bulkCreate(teacher, {
        rows: [{ name: 'Vali Karimov', role: 'parent' }],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toContainEqual({
      index: 0,
      message: "Ota-ona kamida bitta o'quvchiga bog'lanishi kerak",
    });
  });
});

describe('UsersService.bulkCreate username exhaustion', () => {
  it('student row with base + suffixes 2-99 taken -> USERNAME_UNAVAILABLE row error', async () => {
    const { service, run } = makeService({ globalUsers: exhaustedAliUsers() });
    const result: any = await run(() =>
      service.bulkCreate(admin, {
        rows: [{ name: 'Ali Karimov', role: 'student', group: 'Math' }],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      { index: 0, message: "Login yaratib bo'lmadi", code: 'USERNAME_UNAVAILABLE' },
    ]);
    // The colliding base must never be previewed as the row username.
    expect(result.created).toEqual([]);
  });

  it('parent row with exhausted username -> single USERNAME_UNAVAILABLE row error', async () => {
    const { service, run } = makeService({ globalUsers: exhaustedAliUsers() });
    const result: any = await run(() =>
      service.bulkCreate(admin, {
        rows: [{ name: 'Ali Karimov', role: 'parent' }],
        dryRun: true,
      } as never),
    );
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      { index: 0, message: "Login yaratib bo'lmadi", code: 'USERNAME_UNAVAILABLE' },
    ]);
  });

  it('commit with exhausted username fails cleanly before any transaction', async () => {
    const { service, prisma, run } = makeService({ globalUsers: exhaustedAliUsers() });
    await expect(
      run(() =>
        service.bulkCreate(admin, {
          rows: [{ name: 'Ali Karimov', role: 'student', group: 'Math' }],
          dryRun: false,
        } as never),
      ),
    ).rejects.toMatchObject({ code: 'BULK_VALIDATION_FAILED' });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });
});
