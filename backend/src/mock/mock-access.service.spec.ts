import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import { MockAccessService } from './mock-access.service';

function setup(buyerRole: string) {
  const prisma = {
    mockExam: {
      findUnique: vi.fn().mockResolvedValue({ id: 'e1', title: 'Mock', price: 100 }),
    },
    user: {
      findUnique: vi.fn().mockResolvedValue({ id: 'u1', role: buyerRole }),
    },
    mockPurchase: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'p1',
        status: 'pending_confirmation',
        exam: { title: 'Mock' },
        user: { role: buyerRole },
      }),
      upsert: vi.fn().mockResolvedValue({ id: 'p1' }),
      delete: vi.fn().mockResolvedValue({ id: 'p1' }),
    },
  };
  const service = new MockAccessService(
    prisma as never,
    { log: vi.fn() } as never,
    { notify: vi.fn().mockResolvedValue(undefined) } as never,
  );
  return { service, prisma, tenant: new TenantService() };
}

const admin = { id: 'admin1' } as never;

describe('MockAccessService purchase buyer role (A5)', () => {
  it.each(['teacher', 'parent', 'admin'])('confirmPurchase rejects a %s buyer', async (role) => {
    const { service, prisma, tenant } = setup(role);
    await tenant.runInCenter('c1', async () => {
      await expect(service.confirmPurchase(admin, 'e1', 'u1')).rejects.toMatchObject({
        code: 'NOT_A_STUDENT',
        status: 403,
      });
    });
    expect(prisma.mockPurchase.upsert).not.toHaveBeenCalled();
  });

  it('confirmPurchase confirms a student buyer', async () => {
    const { service, prisma, tenant } = setup('student');
    const out = await tenant.runInCenter('c1', () => service.confirmPurchase(admin, 'e1', 'u1'));
    expect(out).toEqual({ confirmed: true });
    expect(prisma.mockPurchase.upsert).toHaveBeenCalledTimes(1);
  });

  it('rejectPurchase rejects a non-student buyer without deleting', async () => {
    const { service, prisma } = setup('teacher');
    await expect(service.rejectPurchase(admin, 'e1', 'u1')).rejects.toMatchObject({
      code: 'NOT_A_STUDENT',
      status: 403,
    });
    expect(prisma.mockPurchase.delete).not.toHaveBeenCalled();
  });

  it('rejectPurchase deletes a pending student purchase', async () => {
    const { service, prisma } = setup('student');
    const out = await service.rejectPurchase(admin, 'e1', 'u1');
    expect(out).toEqual({ rejected: true });
    expect(prisma.mockPurchase.delete).toHaveBeenCalledTimes(1);
  });
});
