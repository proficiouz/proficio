import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import { SettingsService } from './settings.service';

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';

function setup() {
  const values = new Map<string, number>([
    [`${A}:monthlyFee`, 111],
    [`${B}:monthlyFee`, 222],
  ]);
  const prisma = {
    setting: {
      findUnique: vi.fn(async ({ where }: any) => {
        const { centerId, key } = where.centerId_key;
        const v = values.get(`${centerId}:${key}`);
        return v === undefined ? null : { value: v };
      }),
      upsert: vi.fn(async ({ create }: any) => {
        values.set(`${create.centerId}:${create.key}`, Number(create.value));
        return create;
      }),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
  const tenant = new TenantService();
  const service = new SettingsService(prisma as never, tenant);
  return { service, tenant, prisma, values };
}

describe('SettingsService per-center isolation (Phase 2 §6.5)', () => {
  it('each center reads its own values; caches do not leak across centers', async () => {
    const { service, tenant, prisma } = setup();
    await tenant.runInCenter(A, async () => {
      expect(await service.getNumber('monthlyFee')).toBe(111);
    });
    await tenant.runInCenter(B, async () => {
      expect(await service.getNumber('monthlyFee')).toBe(222);
    });
    // Second read in A must come from A's cache entry, still 111.
    await tenant.runInCenter(A, async () => {
      expect(await service.getNumber('monthlyFee')).toBe(111);
    });
    expect(prisma.setting.findUnique).toHaveBeenCalledTimes(2);
  });

  it('setNumber writes only the current center row', async () => {
    const { service, tenant, prisma } = setup();
    await tenant.runInCenter(B, () => service.setNumber('monthlyFee', 999));
    expect(prisma.setting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { centerId_key: { centerId: B, key: 'monthlyFee' } },
        create: { centerId: B, key: 'monthlyFee', value: 999 },
      }),
    );
  });

  it('platform mode throws CENTER_CONTEXT_REQUIRED; no context throws missing', async () => {
    const { service, tenant } = setup();
    await expect(tenant.runPlatform(() => service.getNumber('monthlyFee'))).rejects.toMatchObject({
      code: 'CENTER_CONTEXT_REQUIRED',
      status: 409,
    });
    await expect(service.getNumber('monthlyFee')).rejects.toMatchObject({
      code: 'TENANT_CONTEXT_MISSING',
    });
  });

  it('system mode falls back to Center #1 (TEMP-PHASE2, Phase 5 per-center crons)', async () => {
    const { service, tenant } = setup();
    const C1 = '00000000-0000-4000-8000-000000000001';
    await tenant.runInCenter(C1, () => service.setNumber('monthlyFee', 555));
    await expect(
      tenant.runAsSystem('test', () => service.getNumber('monthlyFee')),
    ).resolves.toBe(555);
  });
});
