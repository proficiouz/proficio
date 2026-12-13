import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import { GameService } from './game.service';

describe('GameService.periodKeyInTz', () => {
  it('computes the period in the center timezone, not server-local', () => {
    // 2026-01-31T20:30Z = 2026-02-01 01:30 in Asia/Tashkent (UTC+5)
    const d = new Date('2026-01-31T20:30:00Z');
    expect(GameService.periodKeyInTz(d, 'Asia/Tashkent')).toBe('2026-02');
    expect(GameService.periodKeyInTz(d, 'UTC')).toBe('2026-01');
  });

  it('falls back to the server-local period for an invalid timezone', () => {
    const d = new Date('2026-03-15T12:00:00Z');
    expect(GameService.periodKeyInTz(d, 'Not/AZone')).toBe(GameService.periodKey(d));
  });
});

describe('GameService.rolloverStale (§9.1 per-center)', () => {
  it('rolls each active center inside its own context and skips suspended centers', async () => {
    const tenant = new TenantService();
    const scanContexts: string[] = [];
    const settingsContexts: string[] = [];
    const archiveCenters: string[] = [];

    const tx = {
      studentProfile: {
        findUnique: vi.fn(async () => ({
          userId: 's1',
          centerId: tenant.currentCenterId(),
          pointsPeriod: '2000-01',
          currentPoints: 50,
          gameQualified: false,
        })),
        updateMany: vi.fn(async () => ({ count: 1 })),
      },
      monthlyPointsArchive: {
        upsert: vi.fn(async (args: any) => {
          archiveCenters.push(args.create.centerId);
          return {};
        }),
      },
      center: {
        findUnique: vi.fn(async () => ({ timezone: 'Asia/Tashkent' })),
      },
    };

    const prisma: any = {
      center: {
        findMany: vi.fn(async (args: any) =>
          args?.where?.status === 'active'
            ? [
                { id: 'c-a', timezone: 'Asia/Tashkent' },
                { id: 'c-b', timezone: 'America/New_York' },
              ]
            : [
                { id: 'c-a', timezone: 'Asia/Tashkent' },
                { id: 'c-b', timezone: 'America/New_York' },
                { id: 'c-suspended', timezone: 'Asia/Tashkent' },
              ],
        ),
      },
      studentProfile: {
        findMany: vi.fn(async () => {
          scanContexts.push(tenant.currentCenterId() ?? 'none');
          return [{ userId: 's1' }];
        }),
      },
      $transaction: vi.fn(async (fn: any) => fn(tx)),
    };
    const settings: any = {
      getNumber: vi.fn(async () => {
        settingsContexts.push(tenant.currentCenterId() ?? 'none');
        return 100;
      }),
    };

    const service = new GameService(prisma, settings, {} as any, {} as any, tenant);
    const rolled = await service.rolloverStale();

    expect(rolled).toBe(2);
    expect(scanContexts).toEqual(['c-a', 'c-b']);
    expect(settingsContexts).toEqual(['c-a', 'c-b']);
    expect(archiveCenters).toEqual(['c-a', 'c-b']);
  });

  it('continues with other centers when one center fails', async () => {
    const tenant = new TenantService();
    const prisma: any = {
      center: {
        findMany: vi.fn(async () => [
          { id: 'c-bad', timezone: 'Asia/Tashkent' },
          { id: 'c-good', timezone: 'Asia/Tashkent' },
        ]),
      },
      studentProfile: {
        findMany: vi.fn(async () => {
          if (tenant.currentCenterId() === 'c-bad') throw new Error('boom');
          return [];
        }),
      },
      $transaction: vi.fn(async (fn: any) => fn({})),
    };
    const settings: any = { getNumber: vi.fn(async () => 100) };
    const service = new GameService(prisma, settings, {} as any, {} as any, tenant);

    await expect(service.rolloverStale()).resolves.toBe(0);
    expect(prisma.studentProfile.findMany).toHaveBeenCalledTimes(2);
  });
});
