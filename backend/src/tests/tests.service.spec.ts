import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { TestsService } from './tests.service';

const req = { headers: {} } as never;
const res = { writeHead: vi.fn(), pipe: vi.fn() } as never;

function setup(question: Record<string, unknown> | null, test: Record<string, unknown> | null = null) {
  const prisma = {
    question: { findUnique: vi.fn().mockResolvedValue(question) },
    test: {
      findUnique: vi.fn().mockImplementation(async () => {
        if (test) return test;
        if (question && typeof question === 'object' && 'test' in question) {
          const t = (question as any).test;
          return { id: 'test-1', ...t, questions: [] };
        }
        return null;
      }),
    },
  };
  const service = new TestsService(prisma as never, { log: vi.fn() } as never);
  return { service, prisma };
}

const viewer = (role: string) => ({ id: 'u1', role }) as never;

describe('TestsService.streamQuestionAudio visibility (H-2)', () => {
  // Allowed paths fall through to the file-existence check, which uses a
  // non-existent key in these fixtures and therefore throws FILE_NOT_FOUND.
  // Denied paths must throw QUESTION_NOT_FOUND before any file access.
  const q = (isDemo: boolean, isActive: boolean) => ({
    id: 'q1',
    audioUrl: 'definitely-not-on-disk.mp3',
    test: { isDemo, isActive },
  });

  it('anonymous: non-demo test audio is denied', async () => {
    const { service } = setup(q(false, true));
    await expect((service as any).streamQuestionAudio('q1', undefined, req, res)).rejects.toMatchObject({
      code: 'QUESTION_NOT_FOUND',
      status: 404,
    });
  });

  it('anonymous: inactive demo test audio is denied', async () => {
    const { service } = setup(q(true, false));
    await expect((service as any).streamQuestionAudio('q1', undefined, req, res)).rejects.toMatchObject({
      code: 'QUESTION_NOT_FOUND',
      status: 404,
    });
  });

  it('anonymous: active demo test audio passes the visibility check', async () => {
    const { service } = setup(q(true, true));
    await expect((service as any).streamQuestionAudio('q1', undefined, req, res)).rejects.toMatchObject({
      code: 'FILE_NOT_FOUND',
    });
  });

  it('authenticated non-staff: inactive test audio is denied even when demo', async () => {
    const { service } = setup(q(true, false));
    await expect((service as any).streamQuestionAudio('q1', viewer('student'), req, res)).rejects.toMatchObject({
      code: 'QUESTION_NOT_FOUND',
      status: 404,
    });
  });

  it('authenticated non-staff: active non-demo test audio passes the visibility check', async () => {
    const { service } = setup(q(false, true));
    await expect((service as any).streamQuestionAudio('q1', viewer('student'), req, res)).rejects.toMatchObject({
      code: 'FILE_NOT_FOUND',
    });
  });

  it('staff: inactive test audio passes the visibility check (preview/edit)', async () => {
    const { service } = setup(q(false, false));
    await expect((service as any).streamQuestionAudio('q1', viewer('teacher'), req, res)).rejects.toMatchObject({
      code: 'FILE_NOT_FOUND',
    });
  });
});

describe('TestsService.getOne visibility (H-3)', () => {
  const testRow = (isActive: boolean) => ({
    id: 'test-1',
    type: 'general',
    title: 'T',
    level: null,
    isDemo: false,
    isActive,
    durationMinutes: null,
    sectionQuestionCounts: null,
    questions: [{ id: 'q1' }],
  });

  it('non-staff cannot see an inactive test', async () => {
    const { service } = setup(null, testRow(false));
    await expect(service.getOne(viewer('student'), 'test-1')).rejects.toMatchObject({
      code: 'TEST_NOT_FOUND',
      status: 404,
    });
  });

  it('non-staff sees an active test as meta only', async () => {
    const { service } = setup(null, testRow(true));
    const out: any = await service.getOne(viewer('student'), 'test-1');
    expect(out.id).toBe('test-1');
    expect(out.questions).toBeUndefined();
  });

  it('staff can still see an inactive test with questions', async () => {
    const { service } = setup(null, testRow(false));
    const out: any = await service.getOne(viewer('admin'), 'test-1');
    expect(out.questions).toHaveLength(1);
  });

  it('guest (viewer undefined) sees an active test as meta only — no questions', async () => {
    const { service } = setup(null, testRow(true));
    const out: any = await service.getOne(undefined, 'test-1');
    expect(out.id).toBe('test-1');
    expect(out.questions).toBeUndefined();
  });

  it('guest cannot see an inactive test (404)', async () => {
    const { service } = setup(null, testRow(false));
    await expect(service.getOne(undefined, 'test-1')).rejects.toMatchObject({
      code: 'TEST_NOT_FOUND',
      status: 404,
    });
  });
});
