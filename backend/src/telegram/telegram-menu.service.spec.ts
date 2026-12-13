import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { BTN, TelegramMenuService } from './telegram-menu.service';

function setup(role: string | null, mode: string = 'center') {
  const prisma = {
    user: {
      findFirst: vi.fn().mockResolvedValue(role ? { id: 'u1', name: 'Test', role } : null),
      findUnique: vi.fn().mockResolvedValue({ id: 'u1', name: 'Test' }),
    },
    studentProfile: {
      count: vi.fn().mockResolvedValue(0),
      findUnique: vi.fn().mockResolvedValue({ currentPoints: 10 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
    group: { count: vi.fn().mockResolvedValue(0) },
    attendance: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0) },
    testAttempt: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    payment: {
      aggregate: vi.fn().mockResolvedValue({ _sum: { amount: 0 } }),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    pointsLog: { findMany: vi.fn().mockResolvedValue([]) },
    parentStudent: { findMany: vi.fn().mockResolvedValue([]) },
  };
  const telegram = { send: vi.fn().mockResolvedValue(undefined), sendMenu: vi.fn() };
  const tenant = {
    current: () =>
      mode === 'center' ? { mode: 'center' as const, centerId: 'c1' } : { mode: 'system' as const, reason: 'test' },
  };
  const service = new TelegramMenuService(prisma as never, telegram as never, tenant as never);
  return { service, prisma, telegram };
}

describe('TelegramMenuService.handleButton role enforcement (H-1)', () => {
  it.each(['student', 'parent', 'teacher'])('%s cannot trigger today/debtors buttons', async (role) => {
    const { service, telegram } = setup(role);
    expect(await service.handleButton(123, BTN.today)).toBe(false);
    expect(await service.handleButton(123, BTN.debtors)).toBe(false);
    expect(telegram.send).not.toHaveBeenCalled();
  });

  it.each(['admin', 'super_admin'])('%s can trigger today/debtors buttons', async (role) => {
    const { service, telegram } = setup(role);
    expect(await service.handleButton(123, BTN.today)).toBe(true);
    expect(await service.handleButton(123, BTN.debtors)).toBe(true);
    expect(telegram.send).toHaveBeenCalledTimes(2);
  });

  it('student/parent cannot trigger teacher-only buttons', async () => {
    for (const role of ['student', 'parent', 'admin']) {
      const { service, telegram } = setup(role);
      expect(await service.handleButton(123, BTN.groups)).toBe(false);
      expect(await service.handleButton(123, BTN.grading)).toBe(false);
      expect(telegram.send).not.toHaveBeenCalled();
    }
  });

  it('student cannot trigger parent-only children button; parent can', async () => {
    const s = setup('student');
    expect(await s.service.handleButton(123, BTN.children)).toBe(false);
    const p = setup('parent');
    expect(await p.service.handleButton(123, BTN.children)).toBe(true);
  });

  it('unlinked chat is refused for every button', async () => {
    const { service, telegram } = setup(null);
    expect(await service.handleButton(999, BTN.today)).toBe(false);
    expect(await service.handleButton(999, BTN.help)).toBe(false);
    expect(telegram.send).not.toHaveBeenCalled();
  });

  it('today/debtors are refused without a center context (§9.2 scoping)', async () => {
    const { service, telegram, prisma } = setup('admin', 'system');
    expect(await service.handleButton(123, BTN.today)).toBe(false);
    expect(await service.handleButton(123, BTN.debtors)).toBe(false);
    expect(telegram.send).not.toHaveBeenCalled();
    expect(prisma.studentProfile.count).not.toHaveBeenCalled();
    expect(prisma.studentProfile.findMany).not.toHaveBeenCalled();
  });

  it('help remains available to all linked roles', async () => {
    for (const role of ['student', 'parent', 'teacher', 'admin', 'super_admin']) {
      const { service } = setup(role);
      expect(await service.handleButton(123, BTN.help)).toBe(true);
    }
  });
});
