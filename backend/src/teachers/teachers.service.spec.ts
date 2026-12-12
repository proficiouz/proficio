import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TeachersService } from './teachers.service';

function setup(isActive: boolean) {
  const prisma = {
    teacher: {
      findUnique: vi.fn().mockResolvedValue({
        id: 't1',
        name: 'T',
        photoKey: 'teachers/a.jpg',
        isActive,
        updatedAt: new Date(),
      }),
    },
  };
  const storage = {
    exists: vi.fn().mockReturnValue(true),
    createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
  };
  const service = new TeachersService(prisma as never, storage as never, { log: vi.fn() } as never, {
    get: () => undefined,
  } as never);
  return { service, storage };
}

describe('TeachersService.photo isActive check (H-6)', () => {
  it('inactive teacher photo returns 404', async () => {
    const { service, storage } = setup(false);
    await expect(service.photo('t1', { writeHead: vi.fn() } as never)).rejects.toMatchObject({
      code: 'TEACHER_NOT_FOUND',
      status: 404,
    });
    expect(storage.createReadStream).not.toHaveBeenCalled();
  });

  it('active teacher photo is served', async () => {
    const { service, storage } = setup(true);
    await service.photo('t1', { writeHead: vi.fn() } as never);
    expect(storage.createReadStream).toHaveBeenCalled();
  });
});
