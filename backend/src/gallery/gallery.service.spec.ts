import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { GalleryService } from './gallery.service';

function setup(isActive: boolean) {
  const prisma = {
    galleryImage: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'g1',
        imageKey: 'gallery/a.jpg',
        isActive,
        updatedAt: new Date(),
      }),
    },
  };
  const storage = {
    exists: vi.fn().mockReturnValue(true),
    createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
  };
  const service = new GalleryService(prisma as never, storage as never, { log: vi.fn() } as never, {
    get: () => undefined,
  } as never);
  return { service, storage };
}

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
