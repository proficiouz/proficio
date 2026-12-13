import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import { VideosService } from './videos.service';

function setup(user: { id: string; isActive: boolean; role?: string } | null) {
  const video = { id: 'v1', fileKey: 'videos/a.mp4', mimeType: 'video/mp4', thumbnailKey: 'thumbnails/a.jpg' };
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(user) },
    videoLesson: {
      findUnique: vi.fn().mockResolvedValue(video),
      findMany: vi.fn().mockResolvedValue([{ ...video, title: 'T', description: null, price: 0, isFreeForApproved: false, createdAt: new Date() }]),
    },
    videoPurchase: {
      findMany: vi.fn().mockResolvedValue([]),
      upsert: vi.fn().mockResolvedValue({ id: 'p1' }),
    },
  };
  const storage = {
    exists: vi.fn().mockReturnValue(true),
    stat: vi.fn().mockReturnValue({ size: 100 }),
    createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
  };
  const tokens = {
    verify: vi.fn().mockReturnValue({ videoId: 'v1', userId: 'u1' }),
    sign: vi.fn(),
  };
  const config = { get: (k: string) => (k === 'PUBLIC_URL' ? 'https://api.proficio.uz' : undefined) };
  const tenant = new TenantService();
  const service = new VideosService(prisma as never, storage as never, tokens as never, { log: vi.fn() } as never, config as never, tenant);
  return { service, prisma, storage, tenant };
}

const req = { headers: {} } as never;
const res = { writeHead: vi.fn() } as never;

describe('VideosService.stream token user re-check (H-5)', () => {
  it('denies when the token user no longer exists', async () => {
    const { service } = setup(null);
    await expect(service.stream('tok', req, res)).rejects.toMatchObject({ status: 403 });
  });

  it('denies when the token user is deactivated', async () => {
    const { service } = setup({ id: 'u1', isActive: false });
    await expect(service.stream('tok', req, res)).rejects.toMatchObject({ status: 403 });
  });

  it('streams for an active token user', async () => {
    const { service, storage } = setup({ id: 'u1', isActive: true });
    await service.stream('tok', req, res);
    expect(storage.createReadStream).toHaveBeenCalled();
  });
});

describe('VideosService.confirmPurchase buyer role (A5)', () => {
  const actor = { id: 'admin1' } as never;
  const dto = { userId: 'u1' } as never;

  it.each(['teacher', 'parent', 'admin'])('rejects a %s buyer with 403 NOT_A_STUDENT', async (role) => {
    const { service, prisma, tenant } = setup({ id: 'u1', isActive: true, role });
    await tenant.runInCenter('c1', async () => {
      await expect(service.confirmPurchase(actor, 'v1', dto)).rejects.toMatchObject({
        code: 'NOT_A_STUDENT',
        status: 403,
      });
    });
    expect(prisma.videoPurchase.upsert).not.toHaveBeenCalled();
  });

  it('confirms a student buyer', async () => {
    const { service, prisma, tenant } = setup({ id: 'u1', isActive: true, role: 'student' });
    const out = await tenant.runInCenter('c1', () => service.confirmPurchase(actor, 'v1', dto));
    expect(out).toEqual({ status: 'purchased' });
    expect(prisma.videoPurchase.upsert).toHaveBeenCalledTimes(1);
  });
});

describe('VideosService.thumbnailUrl (H-5)', () => {
  it('uses the same-origin authenticated proxy path so <img> carries the session', async () => {
    const { service } = setup({ id: 'u1', isActive: true });
    const out: any[] = await service.list(undefined);
    expect(out[0].thumbnailUrl).toBe('/api/backend/videos/v1/thumbnail');
  });
});
