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
    const service = new CentersService(prisma as never, tenant, {} as never, {} as never);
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
    const service = new CentersService(prisma as never, tenant, {} as never, {} as never);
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
