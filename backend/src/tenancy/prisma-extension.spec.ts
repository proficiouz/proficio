import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTenantScoping, rlsMode, tenantPrismaExtension } from './prisma-extension';
import type { TenantContext } from './tenant-context';
import { runWithTenantContext } from './tenant-context';

const C1 = '00000000-0000-4000-8000-000000000001';
const center: TenantContext = { mode: 'center', centerId: C1, actorIsPlatform: false };
const platform: TenantContext = { mode: 'platform' };
const anonymous: TenantContext = { mode: 'anonymous' };
const system: TenantContext = { mode: 'system', reason: 'test' };

/** Run one operation through the scoping handler; returns the args query() received. */
async function runOp(
  ctx: TenantContext | undefined,
  model: string,
  operation: string,
  args: Record<string, unknown> = { where: {} },
) {
  const exec = () =>
    applyTenantScoping({ model, operation, args, query: async (a: any) => a });
  return ctx ? runWithTenantContext(ctx, exec) : exec();
}

describe('tenant Prisma extension — no context fails closed (I2)', () => {
  it.each(['Group', 'User', 'Test', 'AuditLog', 'Teacher', 'Center', 'Answer'])(
    '%s findMany without context throws TENANT_CONTEXT_MISSING',
    async (model) => {
      await expect(runOp(undefined, model, 'findMany')).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
        status: 500,
      });
    },
  );
});

describe('system mode passes through unscoped', () => {
  it('returns args untouched', async () => {
    const args = { where: { role: 'admin' } };
    await expect(runOp(system, 'User', 'findMany', args)).resolves.toBe(args);
  });
});

describe('DIRECT_REQUIRED / USER in center mode', () => {
  it('findMany filters by centerId merged flat with an existing where', async () => {
    const out: any = await runOp(center, 'Attendance', 'findMany', { where: { groupId: 'g1' } });
    expect(out.where).toEqual({ groupId: 'g1', centerId: C1 });
  });

  it('findUnique by id is scoped (extendedWhereUnique flat merge)', async () => {
    const out: any = await runOp(center, 'Group', 'findUnique', { where: { id: 'g1' } });
    expect(out.where).toEqual({ id: 'g1', centerId: C1 });
  });

  it('create forces centerId; foreign centerId throws', async () => {
    const ok: any = await runOp(center, 'Group', 'create', { data: { name: 'A' } });
    expect(ok.data.centerId).toBe(C1);
    await expect(
      runOp(center, 'Group', 'create', { data: { name: 'A', centerId: 'other-center' } }),
    ).rejects.toMatchObject({ code: 'CROSS_CENTER_WRITE', status: 403 });
  });

  it('createMany forces centerId on every row', async () => {
    const out: any = await runOp(center, 'PointsLog', 'createMany', {
      data: [{ studentId: 's1' }, { studentId: 's2', centerId: C1 }],
    });
    expect(out.data).toEqual([
      { studentId: 's1', centerId: C1 },
      { studentId: 's2', centerId: C1 },
    ]);
  });

  it('upsert scopes where and forces create centerId', async () => {
    const out: any = await runOp(center, 'Payment', 'upsert', {
      where: { studentId_month_year: { studentId: 's1', month: 1, year: 2026 } },
      create: { studentId: 's1' },
      update: { state: 'paid' },
    });
    expect(out.where.centerId).toBe(C1);
    expect(out.where.studentId_month_year).toEqual({ studentId: 's1', month: 1, year: 2026 });
    expect(out.create.centerId).toBe(C1);
  });

  it('USER create with role super_admin is forbidden in center mode', async () => {
    await expect(
      runOp(center, 'User', 'create', { data: { role: 'super_admin' } }),
    ).rejects.toMatchObject({ code: 'CROSS_CENTER_WRITE' });
  });

  it('platform mode throws CENTER_CONTEXT_REQUIRED (409)', async () => {
    await expect(runOp(platform, 'Group', 'findMany')).rejects.toMatchObject({
      code: 'CENTER_CONTEXT_REQUIRED',
      status: 409,
    });
    await expect(runOp(platform, 'User', 'create', { data: {} })).rejects.toMatchObject({
      code: 'CENTER_CONTEXT_REQUIRED',
    });
  });

  it('anonymous mode throws on DIRECT models', async () => {
    await expect(runOp(anonymous, 'Payment', 'findMany')).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });
});

describe('LIBRARY_NULLABLE visibility', () => {
  it('center reads see NULL (library) + own rows', async () => {
    const out: any = await runOp(center, 'Test', 'findMany', {});
    expect(out.where).toEqual({ OR: [{ centerId: null }, { centerId: C1 }] });
  });

  it('center writes are restricted to own rows only', async () => {
    const out: any = await runOp(center, 'Test', 'update', {
      where: { id: 't1' },
      data: { title: 'X' },
    });
    expect(out.where).toEqual({ id: 't1', centerId: C1 });
  });

  it('center create forces centerId and isDemo=false', async () => {
    const out: any = await runOp(center, 'MockExam', 'create', { data: { title: 'M', isDemo: true } });
    expect(out.data.centerId).toBe(C1);
    expect(out.data.isDemo).toBe(false);
  });

  it('VideoLesson/Article creates do not gain an isDemo field', async () => {
    const out: any = await runOp(center, 'VideoLesson', 'create', { data: { title: 'V' } });
    expect(out.data).toEqual({ title: 'V', centerId: C1 });
    expect(out.data).not.toHaveProperty('isDemo');
  });

  it('platform reads/writes only NULL rows; create forces NULL', async () => {
    const read: any = await runOp(platform, 'VideoLesson', 'findMany', {});
    expect(read.where).toEqual({ centerId: null });
    const created: any = await runOp(platform, 'VideoLesson', 'create', { data: { title: 'V' } });
    expect(created.data.centerId).toBeNull();
    await expect(
      runOp(platform, 'VideoLesson', 'create', { data: { title: 'V', centerId: C1 } }),
    ).rejects.toMatchObject({ code: 'CROSS_CENTER_WRITE' });
  });

  it('anonymous reads only NULL library rows; writes throw', async () => {
    const out: any = await runOp(anonymous, 'Article', 'findMany', {});
    expect(out.where).toEqual({ centerId: null });
    await expect(runOp(anonymous, 'Article', 'create', { data: {} })).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });
});

describe('LOG_NULLABLE', () => {
  it('center reads/creates are scoped to the center', async () => {
    const read: any = await runOp(center, 'AuditLog', 'findMany', {});
    expect(read.where).toEqual({ centerId: C1 });
    const created: any = await runOp(center, 'EmailMessage', 'create', { data: { toEmail: 'a@b.c' } });
    expect(created.data.centerId).toBe(C1);
  });

  it('platform reads NULL logs; anonymous throws', async () => {
    const read: any = await runOp(platform, 'AuditLog', 'findMany', {});
    expect(read.where).toEqual({ centerId: null });
    await expect(runOp(anonymous, 'AuditLog', 'findMany')).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });
});

describe('PLATFORM_ONLY (Teacher/GalleryImage)', () => {
  it('reads pass in all modes; writes only in platform mode', async () => {
    const args = { where: { isActive: true } };
    await expect(runOp(anonymous, 'Teacher', 'findMany', args)).resolves.toBe(args);
    await expect(runOp(center, 'GalleryImage', 'findMany', args)).resolves.toBe(args);
    await expect(runOp(platform, 'Teacher', 'create', { data: { name: 'T' } })).resolves.toMatchObject({
      data: { name: 'T' },
    });
    await expect(runOp(center, 'Teacher', 'create', { data: { name: 'T' } })).rejects.toMatchObject({
      code: 'PLATFORM_ONLY_WRITE_FORBIDDEN',
      status: 403,
    });
    await expect(runOp(anonymous, 'Teacher', 'delete', { where: { id: 't1' } })).rejects.toMatchObject({
      code: 'PLATFORM_ONLY_WRITE_FORBIDDEN',
    });
  });
});

describe('GLOBAL (Center)', () => {
  it('center mode reads/writes only the own center', async () => {
    const read: any = await runOp(center, 'Center', 'findUnique', { where: { id: C1 } });
    expect(read.where).toEqual({ id: C1 }); // deduped tenant filter
    await expect(runOp(center, 'Center', 'create', { data: { slug: 'new' } })).rejects.toMatchObject({
      code: 'CROSS_CENTER_WRITE',
    });
  });

  it('platform mode passes through; anonymous throws', async () => {
    const args = { where: {} };
    await expect(runOp(platform, 'Center', 'findMany', args)).resolves.toBe(args);
    await expect(runOp(anonymous, 'Center', 'findMany')).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });
});

describe('DERIVED relation-path filtering', () => {
  it('Answer (via DIRECT attempt) filters attempt.centerId', async () => {
    const out: any = await runOp(center, 'Answer', 'findMany', {});
    expect(out.where).toEqual({ attempt: { centerId: C1 } });
  });

  it('Question (via LIBRARY test) reads NULL + own; updates own only', async () => {
    const read: any = await runOp(center, 'Question', 'findMany', {});
    expect(read.where).toEqual({ test: { OR: [{ centerId: null }, { centerId: C1 }] } });
    const upd: any = await runOp(center, 'Question', 'updateMany', { where: {}, data: {} });
    expect(upd.where).toEqual({ test: { centerId: C1 } });
  });

  it('MockQuestion deep path group.section.exam filter', async () => {
    const out: any = await runOp(center, 'MockQuestion', 'findMany', {});
    expect(out.where).toEqual({
      group: { section: { exam: { OR: [{ centerId: null }, { centerId: C1 }] } } },
    });
  });

  it('platform: LIBRARY-derived passes with NULL filter; DIRECT-derived throws 409', async () => {
    const out: any = await runOp(platform, 'Question', 'findMany', {});
    expect(out.where).toEqual({ test: { centerId: null } });
    await expect(runOp(platform, 'MockAnswer', 'findMany')).rejects.toMatchObject({
      code: 'CENTER_CONTEXT_REQUIRED',
    });
  });

  it('user-derived tokens filter through user.centerId', async () => {
    const out: any = await runOp(center, 'RefreshToken', 'findMany', {});
    expect(out.where).toEqual({ user: { centerId: C1 } });
  });

  it('anonymous LIBRARY-derived reads scope to NULL parents; writes throw', async () => {
    const out: any = await runOp(anonymous, 'Question', 'groupBy', { by: ['testId'] });
    expect(out.where).toEqual({ test: { centerId: null } });
    await expect(runOp(anonymous, 'Answer', 'findMany')).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });

  it('platform USER-derived: own rows only (NULL-center users), creates pass', async () => {
    const read: any = await runOp(platform, 'RefreshToken', 'findMany', {});
    expect(read.where).toEqual({ user: { centerId: null } });
    const created: any = await runOp(platform, 'RefreshToken', 'create', { data: { userId: 'super' } });
    expect(created.data).toEqual({ userId: 'super' });
  });
});

describe('bulk ops matrix (§11.4): updateMany/deleteMany per class', () => {
  it('DIRECT_REQUIRED: center scopes bulk writes; platform 409; anonymous throws', async () => {
    const upd: any = await runOp(center, 'Attendance', 'updateMany', {
      where: { groupId: 'g1' },
      data: {},
    });
    expect(upd.where).toEqual({ groupId: 'g1', centerId: C1 });
    const del: any = await runOp(center, 'Attendance', 'deleteMany', { where: {} });
    expect(del.where).toEqual({ centerId: C1 });
    // Conflicting explicit centerId falls back to AND (never widened).
    const conflict: any = await runOp(center, 'Attendance', 'deleteMany', {
      where: { centerId: 'other-center' },
    });
    expect(conflict.where).toEqual({ AND: [{ centerId: 'other-center' }, { centerId: C1 }] });
    for (const op of ['updateMany', 'deleteMany']) {
      await expect(runOp(platform, 'Attendance', op, { where: {} })).rejects.toMatchObject({
        code: 'CENTER_CONTEXT_REQUIRED',
        status: 409,
      });
      await expect(runOp(anonymous, 'Attendance', op, { where: {} })).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      });
    }
  });

  it('USER: center scopes bulk writes; platform 409; anonymous throws', async () => {
    const upd: any = await runOp(center, 'User', 'updateMany', {
      where: { isActive: true },
      data: {},
    });
    expect(upd.where).toEqual({ isActive: true, centerId: C1 });
    const del: any = await runOp(center, 'User', 'deleteMany', { where: {} });
    expect(del.where).toEqual({ centerId: C1 });
    for (const op of ['updateMany', 'deleteMany']) {
      await expect(runOp(platform, 'User', op, { where: {} })).rejects.toMatchObject({
        code: 'CENTER_CONTEXT_REQUIRED',
      });
      await expect(runOp(anonymous, 'User', op, { where: {} })).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      });
    }
  });

  it('LIBRARY_NULLABLE: center bulk writes are own-rows-only; platform NULL-only; anonymous throws', async () => {
    const upd: any = await runOp(center, 'Test', 'updateMany', {
      where: { id: 't1' },
      data: {},
    });
    expect(upd.where).toEqual({ id: 't1', centerId: C1 }); // never {centerId: null} rows
    const del: any = await runOp(center, 'Test', 'deleteMany', { where: {} });
    expect(del.where).toEqual({ centerId: C1 });
    for (const op of ['updateMany', 'deleteMany']) {
      const p: any = await runOp(platform, 'VideoLesson', op, { where: {} });
      expect(p.where).toEqual({ centerId: null });
      await expect(runOp(anonymous, 'Test', op, { where: {} })).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      });
    }
  });

  it('LOG_NULLABLE: center bulk writes scoped; platform NULL-only; anonymous throws', async () => {
    for (const op of ['updateMany', 'deleteMany']) {
      const c: any = await runOp(center, 'AuditLog', op, { where: {} });
      expect(c.where).toEqual({ centerId: C1 });
      const p: any = await runOp(platform, 'AuditLog', op, { where: {} });
      expect(p.where).toEqual({ centerId: null });
      await expect(runOp(anonymous, 'AuditLog', op, { where: {} })).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      });
    }
  });

  it('PLATFORM_ONLY: bulk writes pass only in platform mode, untouched args', async () => {
    for (const op of ['updateMany', 'deleteMany']) {
      const args = { where: {}, data: {} };
      await expect(runOp(platform, 'Teacher', op, args)).resolves.toBe(args);
      await expect(runOp(center, 'GalleryImage', op, { where: {} })).rejects.toMatchObject({
        code: 'PLATFORM_ONLY_WRITE_FORBIDDEN',
        status: 403,
      });
      await expect(runOp(anonymous, 'Teacher', op, { where: {} })).rejects.toMatchObject({
        code: 'PLATFORM_ONLY_WRITE_FORBIDDEN',
      });
    }
  });

  it('DERIVED: center bulk writes filter through the relation path to own rows', async () => {
    const q: any = await runOp(center, 'Question', 'updateMany', { where: {}, data: {} });
    expect(q.where).toEqual({ test: { centerId: C1 } }); // LIBRARY terminal: own only on write
    const qd: any = await runOp(center, 'Question', 'deleteMany', { where: {} });
    expect(qd.where).toEqual({ test: { centerId: C1 } });
    const a: any = await runOp(center, 'Answer', 'updateMany', { where: {}, data: {} });
    expect(a.where).toEqual({ attempt: { centerId: C1 } }); // DIRECT terminal
    const rt: any = await runOp(center, 'RefreshToken', 'deleteMany', { where: {} });
    expect(rt.where).toEqual({ user: { centerId: C1 } }); // USER terminal
    const mq: any = await runOp(center, 'MockQuestion', 'updateMany', { where: {}, data: {} });
    expect(mq.where).toEqual({ group: { section: { exam: { centerId: C1 } } } });
  });

  it('DERIVED platform/anonymous: LIBRARY+USER terminals NULL-scoped, DIRECT-terminal throws 409', async () => {
    for (const op of ['updateMany', 'deleteMany']) {
      const q: any = await runOp(platform, 'Question', op, { where: {} });
      expect(q.where).toEqual({ test: { centerId: null } });
      const rt: any = await runOp(platform, 'RefreshToken', op, { where: {} });
      expect(rt.where).toEqual({ user: { centerId: null } });
      await expect(runOp(platform, 'Answer', op, { where: {} })).rejects.toMatchObject({
        code: 'CENTER_CONTEXT_REQUIRED',
      });
      await expect(runOp(anonymous, 'Question', op, { where: {} })).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      });
    }
    await expect(runOp(anonymous, 'Answer', 'deleteMany', { where: {} })).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });

  it('GLOBAL (Center): center bulk writes touch own row only; platform passes; anonymous throws', async () => {
    for (const op of ['updateMany', 'deleteMany']) {
      const c: any = await runOp(center, 'Center', op, { where: {} });
      expect(c.where).toEqual({ id: C1 });
      const args = { where: {} };
      await expect(runOp(platform, 'Center', op, args)).resolves.toBe(args);
      await expect(runOp(anonymous, 'Center', op, { where: {} })).rejects.toMatchObject({
        code: 'TENANT_CONTEXT_MISSING',
      });
    }
  });

  it('system mode passes bulk ops untouched for every class', async () => {
    for (const model of ['Attendance', 'User', 'Test', 'AuditLog', 'Teacher', 'Question', 'Center']) {
      const args = { where: { anything: true } };
      await expect(runOp(system, model, 'updateMany', args)).resolves.toBe(args);
      await expect(runOp(system, model, 'deleteMany', args)).resolves.toBe(args);
    }
  });
});

describe('RLS wrapping (§9.3)', () => {
  const saved = process.env.RLS_MODE;
  afterEach(() => {
    if (saved === undefined) delete process.env.RLS_MODE;
    else process.env.RLS_MODE = saved;
  });

  it('rlsMode parses off/shadow/enforce and defaults to off', () => {
    delete process.env.RLS_MODE;
    expect(rlsMode()).toBe('off');
    process.env.RLS_MODE = 'shadow';
    expect(rlsMode()).toBe('shadow');
    process.env.RLS_MODE = 'ENFORCE';
    expect(rlsMode()).toBe('enforce');
    process.env.RLS_MODE = 'bogus';
    expect(rlsMode()).toBe('off');
  });

  function mockClient() {
    const tx: any = {
      $executeRawUnsafe: vi.fn(async () => []),
      user: { findMany: vi.fn(async (args: any) => ({ viaTx: true, args })) },
    };
    const client: any = { $transaction: vi.fn(async (fn: any) => fn(tx)) };
    return { client, tx };
  }

  it('enforce: wraps in a tx, sets session tenant config, dispatches once on tx', async () => {
    process.env.RLS_MODE = 'enforce';
    const { client, tx } = mockClient();
    const ext: any = tenantPrismaExtension(() => client);
    const op = ext.query.$allModels.$allOperations;
    const query = vi.fn(async (a: any) => a);

    const out: any = await runWithTenantContext(center, () =>
      op({ model: 'User', operation: 'findMany', args: { where: {} }, query }),
    );

    expect(client.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.$executeRawUnsafe).toHaveBeenCalledTimes(1);
    const [, cid, mode, shadowMode] = tx.$executeRawUnsafe.mock.calls[0];
    expect(cid).toBe(C1);
    expect(mode).toBe('center');
    expect(shadowMode).toBe('center');
    expect(tx.user.findMany).toHaveBeenCalledTimes(1);
    expect(query).not.toHaveBeenCalled(); // dispatched via tx, not the raw query fn
    expect(out.viaTx).toBe(true);
  });

  it('shadow: session mode is shadow with the intended mode preserved', async () => {
    process.env.RLS_MODE = 'shadow';
    const { client, tx } = mockClient();
    const ext: any = tenantPrismaExtension(() => client);
    const op = ext.query.$allModels.$allOperations;

    await runWithTenantContext(platform, () =>
      op({ model: 'User', operation: 'findMany', args: {}, query: vi.fn(async (a: any) => a) }),
    );
    const [, cid, mode, shadowMode] = tx.$executeRawUnsafe.mock.calls[0];
    expect(cid).toBe('');
    expect(mode).toBe('shadow');
    expect(shadowMode).toBe('platform');
  });

  it('off: no transaction wrapping, plain scoped dispatch', async () => {
    delete process.env.RLS_MODE;
    const { client } = mockClient();
    const ext: any = tenantPrismaExtension(() => client);
    const op = ext.query.$allOperations ?? ext.query.$allModels.$allOperations;
    const query = vi.fn(async (a: any) => a);

    const out: any = await runWithTenantContext(center, () =>
      op({ model: 'User', operation: 'findMany', args: { where: {} }, query }),
    );
    expect(client.$transaction).not.toHaveBeenCalled();
    expect(query).toHaveBeenCalledTimes(1);
    expect(out.where).toEqual({ centerId: C1 });
  });
});
