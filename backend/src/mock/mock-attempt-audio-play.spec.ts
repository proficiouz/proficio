import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import { MockAttemptService } from './mock-attempt.service';

function setup(attempt: Record<string, unknown> | null) {
  const prisma = {
    mockAttempt: {
      findUnique: vi.fn().mockResolvedValue(attempt),
      update: vi.fn().mockImplementation(async ({ data }: any) => ({ id: 'a1', ...data })),
    },
    mockQuestionGroup: {
      findUnique: vi.fn().mockResolvedValue({
        id: 'g1',
        audioKey: 'mock/a.mp3',
        audioPlayLimit: 1,
        section: { skill: 'listening' },
      }),
    },
  };
  const service = new MockAttemptService(
    prisma as never,
    { assertCanStart: vi.fn() } as never,
    {} as never,
    { get: () => undefined } as never,
  );
  return { service, prisma };
}

const student = { id: 'student-1', role: 'student' } as never;
const teacher = { id: 't1', role: 'teacher' } as never;

describe('MockAttemptService.recordAudioPlay ownership (H-7)', () => {
  it('denies a student when the attempt belongs to someone else', async () => {
    const { service } = setup({ id: 'a1', studentId: 'other', mode: 'timed', audioPlays: {} });
    await expect(service.recordAudioPlay(student, 'a1', 'g1')).rejects.toMatchObject({
      code: 'AUDIO_PLAY_DENIED',
      status: 403,
    });
  });

  it('denies a student when the attempt is missing', async () => {
    const { service } = setup(null);
    await expect(service.recordAudioPlay(student, 'missing', 'g1')).rejects.toMatchObject({
      code: 'AUDIO_PLAY_DENIED',
      status: 403,
    });
  });

  it('denies when there is no authenticated user or attempt id (fail closed)', async () => {
    const { service } = setup({ id: 'a1', studentId: 'student-1', mode: 'timed', audioPlays: {} });
    await expect(service.recordAudioPlay(undefined, 'a1', 'g1')).rejects.toMatchObject({
      code: 'AUDIO_PLAY_DENIED',
    });
    await expect(service.recordAudioPlay(student, undefined, 'g1')).rejects.toMatchObject({
      code: 'AUDIO_PLAY_DENIED',
    });
  });

  it('keeps staff preview behaviour: staff is allowed regardless of owner', async () => {
    const { service, prisma } = setup({ id: 'a1', studentId: 'other', mode: 'timed', audioPlays: {} });
    await expect(service.recordAudioPlay(teacher, 'a1', 'g1')).resolves.toMatchObject({
      allowed: true,
      limited: false,
    });
    expect(prisma.mockAttempt.update).not.toHaveBeenCalled();
  });

  it('owner in practice mode is allowed without counting', async () => {
    const { service } = setup({ id: 'a1', studentId: 'student-1', mode: 'practice', audioPlays: {} });
    await expect(service.recordAudioPlay(student, 'a1', 'g1')).resolves.toMatchObject({
      allowed: true,
      limited: false,
    });
  });

  it('owner in timed mode counts the play and blocks replay over the limit', async () => {
    const first = setup({ id: 'a1', studentId: 'student-1', mode: 'timed', audioPlays: {} });
    await expect(first.service.recordAudioPlay(student, 'a1', 'g1')).resolves.toMatchObject({
      allowed: true,
      plays: 1,
      limited: true,
    });

    const second = setup({ id: 'a1', studentId: 'student-1', mode: 'timed', audioPlays: { g1: 1 } });
    await expect(second.service.recordAudioPlay(student, 'a1', 'g1')).rejects.toMatchObject({
      code: 'AUDIO_REPLAY_BLOCKED',
      status: 403,
    });
  });
});
