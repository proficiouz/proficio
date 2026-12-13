import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TenantService } from '../tenancy/tenant.service';
import { VideosService } from './videos.service';

function setup(
  user: Record<string, unknown> | null,
  opts: { video?: Record<string, unknown>; purchase?: Record<string, unknown> | null } = {},
) {
  const video = {
    id: 'v1', fileKey: 'videos/a.mp4', mimeType: 'video/mp4', thumbnailKey: 'thumbnails/a.jpg',
    price: 0, isFreeForApproved: false, ...opts.video,
  };
  const prisma = {
    user: { findUnique: vi.fn().mockResolvedValue(user) },
    videoLesson: {
      findUnique: vi.fn().mockResolvedValue(video),
      findMany: vi.fn().mockResolvedValue([{ ...video, title: 'T', description: null, price: 0, isFreeForApproved: false, createdAt: new Date() }]),
      create: vi.fn().mockImplementation(async ({ data }: any) => ({ id: 'v1', ...data, createdAt: new Date() })),
    },
    videoPurchase: {
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(opts.purchase ?? null),
      upsert: vi.fn().mockResolvedValue({ id: 'p1' }),
    },
  };
  const storage = {
    exists: vi.fn().mockReturnValue(true),
    stat: vi.fn().mockReturnValue({ size: 100 }),
    createReadStream: vi.fn().mockReturnValue({ pipe: vi.fn() }),
    move: vi.fn((_src: string, dst: string) => dst),
    delete: vi.fn(),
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

describe('VideosService.stream purchase re-validation', () => {
  const paid = { price: 1000, isFreeForApproved: false };
  const studentUser = (over: Record<string, unknown> = {}) => ({
    id: 'u1', isActive: true, role: 'student', centerId: 'c1',
    studentProfile: { isApproved: false }, ...over,
  });

  it('rejects a paid video without purchase (403 STREAM_TOKEN_INVALID, no stream)', async () => {
    const { service, storage } = setup(studentUser(), { video: paid, purchase: null });
    await expect(service.stream('tok', req, res)).rejects.toMatchObject({
      code: 'STREAM_TOKEN_INVALID',
      status: 403,
    });
    expect(storage.createReadStream).not.toHaveBeenCalled();
  });

  it('rejects when purchase is only pending_confirmation', async () => {
    const { service, storage } = setup(studentUser(), {
      video: paid,
      purchase: { status: 'pending_confirmation' },
    });
    await expect(service.stream('tok', req, res)).rejects.toMatchObject({ code: 'STREAM_TOKEN_INVALID', status: 403 });
    expect(storage.createReadStream).not.toHaveBeenCalled();
  });

  it('streams with a purchased status', async () => {
    const { service, storage } = setup(studentUser(), { video: paid, purchase: { status: 'purchased' } });
    await service.stream('tok', req, res);
    expect(storage.createReadStream).toHaveBeenCalled();
  });

  it('streams free-for-approved video for an approved student without purchase', async () => {
    const { service, storage } = setup(
      studentUser({ studentProfile: { isApproved: true } }),
      { video: { price: 1000, isFreeForApproved: true }, purchase: null },
    );
    await service.stream('tok', req, res);
    expect(storage.createReadStream).toHaveBeenCalled();
  });

  it('staff bypass: teacher streams a paid video without purchase', async () => {
    const { service, storage } = setup(
      studentUser({ role: 'teacher', studentProfile: null }),
      { video: paid, purchase: null },
    );
    await service.stream('tok', req, res);
    expect(storage.createReadStream).toHaveBeenCalled();
  });
});

describe('VideosService.create center-prefixed keys', () => {
  const actor = { id: 'admin1', role: 'admin' } as never;
  const dto = { title: 'T', description: null, price: 0, isFreeForApproved: true } as never;
  const files = {
    file: [{ filename: 'f.mp4', mimetype: 'video/mp4' }],
    thumbnail: [{ filename: 't.jpg', mimetype: 'image/jpeg' }],
  } as never;

  it('moves file+thumbnail under centers/<centerId>/ and stores final keys', async () => {
    const { service, prisma, storage, tenant } = setup({ id: 'u1', isActive: true });
    await tenant.runInCenter('c1', () => service.create(actor, dto, files));
    expect(storage.move).toHaveBeenCalledWith('videos/f.mp4', 'centers/c1/videos/f.mp4');
    expect(storage.move).toHaveBeenCalledWith('thumbnails/t.jpg', 'centers/c1/thumbnails/t.jpg');
    const data = (prisma.videoLesson.create as ReturnType<typeof vi.fn>).mock.calls[0][0].data;
    expect(data.fileKey).toBe('centers/c1/videos/f.mp4');
    expect(data.thumbnailKey).toBe('centers/c1/thumbnails/t.jpg');
  });

  it('uses platform/ prefix in platform context', async () => {
    const { service, prisma, storage, tenant } = setup({ id: 'u1', isActive: true });
    const runPlatform = (tenant as any).runInPlatform ?? (tenant as any).runAsPlatform;
    if (typeof runPlatform === 'function') {
      await runPlatform.call(tenant, () => service.create(actor, dto, files));
    } else {
      const { runWithTenantContext } = await import('../tenancy/tenant-context');
      await runWithTenantContext({ mode: 'platform' }, () => service.create(actor, dto, files));
    }
    expect(storage.move).toHaveBeenCalledWith('videos/f.mp4', 'platform/videos/f.mp4');
    const data = (prisma.videoLesson.create as ReturnType<typeof vi.fn>).mock.calls[0][0].data;
    expect(data.fileKey).toBe('platform/videos/f.mp4');
    expect(data.thumbnailKey).toBe('platform/thumbnails/t.jpg');
  });
});

describe('VideosService.thumbnailUrl (H-5)', () => {
  it('uses the same-origin authenticated proxy path so <img> carries the session', async () => {
    const { service } = setup({ id: 'u1', isActive: true });
    const out: any[] = await service.list(undefined);
    expect(out[0].thumbnailUrl).toBe('/api/backend/videos/v1/thumbnail');
  });
});
