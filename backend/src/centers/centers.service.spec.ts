import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import { CentersService, slugBaseFromName } from './centers.service';

describe('slugBaseFromName', () => {
  it('slugifies latin names compactly', () => {
    expect(slugBaseFromName('Smart Kids')).toBe('smartkids');
    expect(slugBaseFromName("Bilim O'quv Markazi")).toBe('bilimoquvmar');
  });

  it('transliterates Uzbek Cyrillic', () => {
    expect(slugBaseFromName('Шарқ')).toBe('sharq');
  });

  it('pads too-short names to at least 3 chars', () => {
    expect(slugBaseFromName('AI')).toBe('aicenter');
    expect(slugBaseFromName('')).toBe('center');
  });

  it('caps at 12 chars', () => {
    expect(slugBaseFromName('averyverylongcentername')).toHaveLength(12);
  });
});

describe('CentersService platform-mode assertion (§8.1)', () => {
  function setup() {
    const tenant = new TenantService();
    const prisma = {
      center: {
        findUnique: vi.fn().mockResolvedValue(null),
      },
    };
    const service = new CentersService(prisma as never, tenant, {} as never, {} as never, {} as never);
    return { service, tenant, prisma };
  }

  it('slugAvailability works in platform mode and reports reserved slugs', async () => {
    const { service, tenant } = setup();
    const out = await tenant.runPlatform(() => service.slugAvailability('Smart Kids'));
    expect(out).toEqual({ slug: 'smartkids', available: true });

    const reserved = await tenant.runPlatform(() => service.slugAvailability('Admin'));
    expect(reserved).toEqual({ slug: 'admin', available: false });
  });

  it('slugAvailability rejects acting/center contexts with 409', async () => {
    const { service, tenant } = setup();
    await expect(
      tenant.runInCenter('c1', async () => service.slugAvailability('Smart Kids')),
    ).rejects.toMatchObject({ code: 'CENTER_CONTEXT_REQUIRED', status: 409 });
  });

  it('listAdmins returns center admins in platform mode only', async () => {
    const tenant = new TenantService();
    const admins = [{ id: 'a1', username: 'x.admin', name: 'A', email: null, isActive: true, createdAt: new Date() }];
    const prisma = {
      center: { findUnique: vi.fn().mockResolvedValue({ id: 'c1' }) },
      user: { findMany: vi.fn().mockResolvedValue(admins) },
    };
    const service = new CentersService(prisma as never, tenant, {} as never, {} as never, {} as never);
    const out = await tenant.runPlatform(() => service.listAdmins('c1'));
    expect(out).toEqual(admins);
    await expect(
      tenant.runInCenter('c1', async () => service.listAdmins('c1')),
    ).rejects.toMatchObject({ code: 'CENTER_CONTEXT_REQUIRED', status: 409 });
  });

  it('list rejects non-platform contexts', async () => {
    const { service, tenant } = setup();
    await expect(
      tenant.runInCenter('c1', async () => service.list({ page: 1, limit: 20 } as never)),
    ).rejects.toMatchObject({ code: 'CENTER_CONTEXT_REQUIRED', status: 409 });
  });
});

describe('CentersService.create atomicity (single tx)', () => {
  function setupCreate(adminFails: boolean) {
    const tenant = new TenantService();
    const committed: Array<{ id: string }> = [];
    const centerRow = (data: Record<string, unknown>) => ({
      id: 'c-new',
      status: 'active',
      timezone: 'Asia/Tashkent',
      locale: 'uz',
      phone: null,
      address: null,
      telegramUrl: null,
      instagramUrl: null,
      logoKey: null,
      suspendedAt: null,
      suspendedReason: null,
      setupCompletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
    });
    const tx = {
      center: {
        create: vi.fn(async ({ data }: any) => {
          const row = centerRow(data);
          pending.push(row);
          return row;
        }),
      },
      setting: { createMany: vi.fn(async () => ({ count: 4 })) },
      user: {
        create: adminFails
          ? vi.fn(async () => {
              throw new Error('user boom');
            })
          : vi.fn(async ({ data }: any) => ({
              id: 'admin-1',
              username: data.username,
              name: data.name,
              email: data.email,
              role: data.role,
            })),
      },
    };
    let pending: Array<{ id: string }> = [];
    const prisma = {
      center: {
        findUnique: vi.fn().mockResolvedValue(null),
        delete: vi.fn().mockResolvedValue({}),
      },
      $transaction: vi.fn(async (fn: any) => {
        pending = [];
        const out = await fn(tx); // on throw, pending never commits (rollback)
        committed.push(...pending);
        return out;
      }),
    };
    const identity = {
      assertEmailAvailable: vi.fn().mockResolvedValue(undefined),
      generateTemporaryPassword: vi.fn().mockReturnValue('TempPass1'),
      generateUsername: vi.fn(async (slug: string) => `${slug}.admin`),
    };
    const service = new CentersService(
      prisma as never,
      tenant,
      identity as never,
      { log: vi.fn().mockResolvedValue(undefined) } as never,
      {} as never,
    );
    return { service, tenant, prisma, tx, committed };
  }

  const dto = { name: 'Smart Kids', adminName: 'Boss Admin' } as never;
  const actor = { id: 'super-1' } as never;

  it('creates center + settings + first admin in one transaction', async () => {
    const { service, tenant, prisma, tx, committed } = setupCreate(false);
    const out: any = await tenant.runPlatform(() => service.create(actor, dto));
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(committed.map((c) => c.id)).toEqual(['c-new']);
    expect(out.center).toMatchObject({ id: 'c-new', slug: 'smartkids', logoUrl: null });
    expect(out.admin.user).toMatchObject({ username: 'smartkids.admin', role: 'admin' });
    expect(out.admin.credentials.username).toBe('smartkids.admin');
    const settingData = ((tx.setting.createMany as any).mock.calls[0][0] as any).data;
    expect(settingData.length).toBeGreaterThan(0);
    expect(settingData.every((r: any) => r.centerId === 'c-new')).toBe(true);
    expect((tx.user.create.mock.calls[0][0] as any).data.centerId).toBe('c-new');
  });

  it('failure in admin creation leaves no center (tx rollback, no compensating delete)', async () => {
    const { service, tenant, prisma, committed } = setupCreate(true);
    await expect(tenant.runPlatform(() => service.create(actor, dto))).rejects.toThrow('user boom');
    expect(committed).toEqual([]);
    expect(prisma.center.delete).not.toHaveBeenCalled();
  });
});

describe('CentersService logo + storage usage', () => {
  const centerRow = (logoKey: string | null) => ({
    id: 'c1',
    slug: 'smartkids',
    name: 'Smart Kids',
    status: 'active',
    timezone: 'Asia/Tashkent',
    locale: 'uz',
    phone: null,
    address: null,
    telegramUrl: null,
    instagramUrl: null,
    logoKey,
    suspendedAt: null,
    suspendedReason: null,
    setupCompletedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  function setupLogo() {
    const tenant = new TenantService();
    const storage = {
      delete: vi.fn(),
      exists: vi.fn().mockReturnValue(true),
      createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
      getCenterUsage: vi.fn().mockReturnValue({ bytes: 2048, files: 3, prefix: 'centers/c1/' }),
    };
    const prisma = {
      center: {
        findUnique: vi.fn().mockResolvedValue(centerRow('centers/c1/logo/old.png')),
        update: vi.fn(async ({ data }: any) => centerRow(data.logoKey)),
      },
    };
    const service = new CentersService(
      prisma as never,
      tenant,
      {} as never,
      { log: vi.fn().mockResolvedValue(undefined) } as never,
      storage as never,
    );
    return { service, tenant, prisma, storage };
  }

  it('uploadMyLogo stores logoKey, deletes previous file, returns minted logoUrl', async () => {
    const { service, tenant, prisma, storage } = setupLogo();
    const file = { filename: 'newuuid.png' } as never;
    const out: any = await tenant.runInCenter('c1', async () =>
      service.uploadMyLogo({ id: 'a1' } as never, file),
    );
    expect(prisma.center.update).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { logoKey: 'centers/c1/logo/newuuid.png' },
    });
    expect(storage.delete).toHaveBeenCalledWith('centers/c1/logo/old.png');
    expect(out.logoUrl).toBe('/api/backend/centers/c1/logo');
  });

  it('uploadMyLogo requires a file', async () => {
    const { service, tenant } = setupLogo();
    await expect(
      tenant.runInCenter('c1', async () => service.uploadMyLogo({ id: 'a1' } as never, undefined)),
    ).rejects.toMatchObject({ code: 'FILE_REQUIRED', status: 400 });
  });

  it('getMyStorageUsage returns centerId/prefix/bytes/files from storage', async () => {
    const { service, tenant, storage } = setupLogo();
    const out = await tenant.runInCenter('c1', async () => service.getMyStorageUsage());
    expect(storage.getCenterUsage).toHaveBeenCalledWith('c1');
    expect(out).toEqual({ centerId: 'c1', prefix: 'centers/c1/', bytes: 2048, files: 3 });
    await expect(
      tenant.runPlatform(async () => service.getMyStorageUsage()),
    ).rejects.toMatchObject({ code: 'CENTER_CONTEXT_REQUIRED' });
  });

  it('logo streams the file with cache headers; 404 when no logo', async () => {
    const { service, tenant, prisma, storage } = setupLogo();
    const pipe = vi.fn();
    storage.createReadStream.mockReturnValue({ pipe });
    const res = { writeHead: vi.fn() };
    await tenant.runAnonymous(async () => service.logo('c1', res as never));
    expect(res.writeHead).toHaveBeenCalledWith(200, {
      'Content-Type': 'image/png',
      'Cache-Control': 'private, no-cache, must-revalidate',
    });
    expect(pipe).toHaveBeenCalledWith(res);

    prisma.center.findUnique.mockResolvedValue({ logoKey: null });
    await expect(
      tenant.runAnonymous(async () => service.logo('c1', res as never)),
    ).rejects.toMatchObject({ code: 'LOGO_NOT_FOUND', status: 404 });
  });
});
