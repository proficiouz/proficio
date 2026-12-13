import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TelegramLinkService } from './telegram-link.service';

describe('TelegramLinkService.createLinkToken (H-8)', () => {
  it('only deletes tokens belonging to the caller, never other users expired tokens', async () => {
    const deleteMany = vi.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      telegramLinkToken: {
        deleteMany,
        create: vi.fn().mockResolvedValue({ id: 't1' }),
      },
    };
    const telegram = { enabled: true, getBotUsername: vi.fn().mockResolvedValue('test_bot') };
    const config = { get: (_k: string) => '10' };
    const service = new TelegramLinkService(
      prisma as never,
      telegram as never,
      config as never,
      {} as never,
      { runInCenter: (_id: string, fn: () => Promise<unknown>) => fn() } as never,
    );

    const user = { id: 'user-1' } as never;
    await service.createLinkToken(user);

    expect(deleteMany).toHaveBeenCalledTimes(1);
    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });
});
