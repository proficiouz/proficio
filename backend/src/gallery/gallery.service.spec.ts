import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { runWithTenantContext } from '../tenancy/tenant-context';
import { GalleryService } from './gallery.service';

const CENTER_ID = '00000000-0000-4000-8000-000000000001';

function galleryRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    imageKey: 'gallery/a.jpg',
    label: null,
    link: null,
    alt: null,
    sortOrder: 0,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function setup(isActive: boolean) {
  const prisma = {
    galleryImage: {
      findUnique: vi.fn().mockResolvedValue(galleryRow({ isActive })),
      create: vi
        .fn()
        .mockImplementation(async (args: { data: Record<string, unknown> }) =>
          galleryRow({ ...args.data }),
        ),
      update: vi
        .fn()
        .mockImplementation(async (args: { data: Record<string, unknown> }) =>
          galleryRow({ ...args.data }),
        ),
    },
  };
  const storage = {
    exists: vi.fn().mockReturnValue(true),
    createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
    move: vi.fn((_src: string, dst: string) => dst),
    delete: vi.fn(),
  };
  const service = new GalleryService(prisma as never, storage as never, { log: vi.fn() } as never, {
    get: () => undefined,
  } as never);
  return { service, storage, prisma };
}

const inCenter = <T>(fn: () => Promise<T>) =>
  runWithTenantContext({ mode: 'center', centerId: CENTER_ID, actorIsPlatform: true }, fn);

describe('GalleryService.image isActive check (H-6)', () => {
  it('inactive gallery image returns 404', async () => {
    const { service, storage } = setup(false);
    await expect(service.image('g1', { writeHead: vi.fn() } as never)).rejects.toMatchObject({
      code: 'GALLERY_NOT_FOUND',
      status: 404,
    });
    expect(storage.createReadStream).not.toHaveBeenCalled();
  });

  it('active gallery image is served', async () => {
    const { service, storage } = setup(true);
    await service.image('g1', { writeHead: vi.fn() } as never);
    expect(storage.createReadStream).toHaveBeenCalled();
  });
});

describe('GalleryService image prefixing', () => {
  const actor = { id: 'admin-1' } as never;

  it('create moves image to centers/<centerId>/gallery/ and stores final key', async () => {
    const { service, storage, prisma } = setup(true);
    const file = { filename: 'new.jpg' } as Express.Multer.File;
    await inCenter(() => service.create(actor, {} as never, file));
    expect(storage.move).toHaveBeenCalledWith(
      'gallery/new.jpg',
      `centers/${CENTER_ID}/gallery/new.jpg`,
    );
    expect(prisma.galleryImage.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ imageKey: `centers/${CENTER_ID}/gallery/new.jpg` }),
      }),
    );
  });

  it('update moves image to center prefix and deletes old (legacy) key', async () => {
    const { service, storage, prisma } = setup(true);
    const file = { filename: 'new.jpg' } as Express.Multer.File;
    await inCenter(() => service.update(actor, 'g1', {} as never, file));
    expect(storage.move).toHaveBeenCalledWith(
      'gallery/new.jpg',
      `centers/${CENTER_ID}/gallery/new.jpg`,
    );
    expect(prisma.galleryImage.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ imageKey: `centers/${CENTER_ID}/gallery/new.jpg` }),
      }),
    );
    expect(storage.delete).toHaveBeenCalledWith('gallery/a.jpg');
  });

  it('platform mode (super_admin, no acting center) uses platform/ prefix instead of throwing', async () => {
    const { service, storage } = setup(true);
    const file = { filename: 'new.jpg' } as Express.Multer.File;
    await runWithTenantContext({ mode: 'platform' }, () =>
      service.create(actor, {} as never, file),
    );
    expect(storage.move).toHaveBeenCalledWith('gallery/new.jpg', 'platform/gallery/new.jpg');
  });
});
