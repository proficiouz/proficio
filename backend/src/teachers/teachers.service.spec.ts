import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { runWithTenantContext } from '../tenancy/tenant-context';
import { TeachersService } from './teachers.service';

const CENTER_ID = '00000000-0000-4000-8000-000000000001';

function teacherRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 't1',
    name: 'T',
    specialty: 'IELTS',
    achievement: null,
    bio: null,
    experienceYears: null,
    photoKey: 'teachers/a.jpg',
    socialUrl: null,
    sortOrder: 0,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function setup(isActive: boolean) {
  const prisma = {
    teacher: {
      findUnique: vi.fn().mockResolvedValue(teacherRow({ isActive })),
      create: vi
        .fn()
        .mockImplementation(async (args: { data: Record<string, unknown> }) =>
          teacherRow({ ...args.data }),
        ),
      update: vi
        .fn()
        .mockImplementation(async (args: { data: Record<string, unknown> }) =>
          teacherRow({ ...args.data }),
        ),
    },
  };
  const storage = {
    exists: vi.fn().mockReturnValue(true),
    createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
    move: vi.fn((_src: string, dst: string) => dst),
    delete: vi.fn(),
  };
  const service = new TeachersService(prisma as never, storage as never, { log: vi.fn() } as never, {
    get: () => undefined,
  } as never);
  return { service, storage, prisma };
}

const inCenter = <T>(fn: () => Promise<T>) =>
  runWithTenantContext({ mode: 'center', centerId: CENTER_ID, actorIsPlatform: true }, fn);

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

describe('TeachersService photo prefixing', () => {
  const actor = { id: 'admin-1' } as never;

  it('create moves photo to centers/<centerId>/teachers/ and stores final key', async () => {
    const { service, storage, prisma } = setup(true);
    const photo = { filename: 'new.jpg' } as Express.Multer.File;
    await inCenter(() =>
      service.create(actor, { name: ' T ', specialty: ' IELTS ' } as never, photo),
    );
    expect(storage.move).toHaveBeenCalledWith(
      'teachers/new.jpg',
      `centers/${CENTER_ID}/teachers/new.jpg`,
    );
    expect(prisma.teacher.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ photoKey: `centers/${CENTER_ID}/teachers/new.jpg` }),
      }),
    );
  });

  it('update moves photo to center prefix and deletes old (legacy) key', async () => {
    const { service, storage, prisma } = setup(true);
    const photo = { filename: 'new.jpg' } as Express.Multer.File;
    await inCenter(() => service.update(actor, 't1', {} as never, photo));
    expect(storage.move).toHaveBeenCalledWith(
      'teachers/new.jpg',
      `centers/${CENTER_ID}/teachers/new.jpg`,
    );
    expect(prisma.teacher.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ photoKey: `centers/${CENTER_ID}/teachers/new.jpg` }),
      }),
    );
    expect(storage.delete).toHaveBeenCalledWith('teachers/a.jpg');
  });

  it('platform mode (super_admin, no acting center) uses platform/ prefix instead of throwing', async () => {
    const { service, storage } = setup(true);
    const photo = { filename: 'new.jpg' } as Express.Multer.File;
    await runWithTenantContext({ mode: 'platform' }, () =>
      service.create(actor, { name: ' T ', specialty: ' IELTS ' } as never, photo),
    );
    expect(storage.move).toHaveBeenCalledWith('teachers/new.jpg', 'platform/teachers/new.jpg');
  });
});
