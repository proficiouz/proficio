import 'reflect-metadata';
import { execFileSync } from 'node:child_process';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../app.module';
import { AppException } from '../common/app.exception';
import { GameService } from '../game/game.service';
import { PrismaService } from '../prisma/prisma.service';
import { BTN, TelegramMenuService } from '../telegram/telegram-menu.service';
import { TenantService } from './tenant.service';

/**
 * Integration isolation suite (prompt §11.5, invariant I3/I4/I10).
 * Real Postgres + booted Nest app; two centers (A/B) with full fixtures plus
 * platform library rows and a platform super_admin. Asserts foreign IDs are
 * 404, lists contain no foreign rows, settings caches stay per-center,
 * platform/acting/suspended behaviour, and DB-layer rejection (triggers,
 * CHECKs, NOT NULL after §6.10) via raw clients that bypass the extension.
 *
 * Runs only when TENANCY_INTEGRATION_DB_URL is set (CI backend job sets it;
 * local `npm test` skips it). The env var supplies credentials/host; the
 * suite creates and drops its own `tenancy_isolation_tmp` database.
 */
const INTEGRATION_URL = process.env.TENANCY_INTEGRATION_DB_URL;
const TEST_DB = 'tenancy_isolation_tmp';
const PASSWORD_HASH = '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.'; // Legacy123!
const NOW = new Date();

const A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const B = 'bbbbbbbb-0000-4000-8000-00000000000b';
const U = {
  super: 'c0000000-0000-4000-8000-000000000001',
  adminA: 'a0000000-0000-4000-8000-0000000000a1',
  teacherA: 'a0000000-0000-4000-8000-0000000000a2',
  studentA: 'a0000000-0000-4000-8000-0000000000a3',
  studentA2: 'a0000000-0000-4000-8000-0000000000a4',
  parentA: 'a0000000-0000-4000-8000-0000000000a5',
  adminB: 'b0000000-0000-4000-8000-0000000000b1',
  teacherB: 'b0000000-0000-4000-8000-0000000000b2',
  studentB: 'b0000000-0000-4000-8000-0000000000b3',
};
const G = { A: 'aa000000-0000-4000-8000-000000000001', B: 'bb000000-0000-4000-8000-000000000001' };
const T = {
  lib: 'cc000000-0000-4000-8000-000000000001',
  A: 'aa000000-0000-4000-8000-000000000010',
  B: 'bb000000-0000-4000-8000-000000000010',
};
const ART = {
  lib: 'cc000000-0000-4000-8000-000000000020',
  A: 'aa000000-0000-4000-8000-000000000020',
  B: 'bb000000-0000-4000-8000-000000000020',
};
const VIDEO_LIB = 'cc000000-0000-4000-8000-000000000030';
const EXAM_LIB = 'cc000000-0000-4000-8000-000000000040';

function dbUrlWith(db: string): string {
  const u = new URL(INTEGRATION_URL as string);
  u.pathname = `/${db}`;
  return u.toString();
}

describe.skipIf(!INTEGRATION_URL)('tenant isolation (integration, §11.5)', () => {
  let app: INestApplication;
  let base = '';
  let raw: PrismaClient;
  let tokens: Record<string, { accessToken: string; refreshToken: string }> = {};

  async function api(method: string, path: string, opts: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.headers ?? {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return { status: res.status, json, text };
  }

  async function login(email: string) {
    const r = await api('POST', '/auth/login', { body: { email, password: 'Legacy123!' } });
    if (r.status !== 200) throw new Error(`login ${email} failed: ${r.text}`);
    return r.json.data as { accessToken: string; refreshToken: string };
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = dbUrlWith(TEST_DB);
    process.env.JWT_SECRET ??= 'ci-test-jwt-secret-0123456789abcdef';
    process.env.STREAM_TOKEN_SECRET ??= 'ci-test-stream-secret-0123456789ab';
    process.env.TELEGRAM_MODE = 'off';
    process.env.AUTH_REQUIRE_VERIFIED_EMAIL ??= 'true';

    const admin = new PrismaClient({ datasources: { db: { url: dbUrlWith('postgres') } } });
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`);
    await admin.$executeRawUnsafe(`CREATE DATABASE "${TEST_DB}"`);
    await admin.$disconnect();

    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: dbUrlWith(TEST_DB) },
      shell: true,
      stdio: 'pipe',
    });

    raw = new PrismaClient({ datasources: { db: { url: dbUrlWith(TEST_DB) } } });
    await seed(raw);

    // NestFactory boot (no @nestjs/testing dependency added).
    app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: false });
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        exceptionFactory: () => new AppException('VALIDATION_ERROR', 'Validation failed', 400),
      }),
    );
    await app.listen(0);
    const port = (app.getHttpServer().address() as { port: number }).port;
    base = `http://127.0.0.1:${port}/v1`;

    tokens = {
      super: await login('root@platform.test'),
      adminA: await login('admin@a.test'),
      adminB: await login('admin@b.test'),
      teacherA: await login('teacher@a.test'),
      studentA: await login('student@a.test'),
      studentA2: await login('student2@a.test'),
      parentA: await login('parent@a.test'),
      studentB: await login('student@b.test'),
    };
  }, 300_000);

  afterAll(async () => {
    await app?.close().catch(() => undefined);
    await raw?.$disconnect().catch(() => undefined);
    const admin = new PrismaClient({ datasources: { db: { url: dbUrlWith('postgres') } } });
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`).catch(() => undefined);
    await admin.$disconnect();
  }, 60_000);

  it('users list is center-scoped for center admins', async () => {
    const r = await api('GET', '/users?limit=100', { token: tokens.adminA.accessToken });
    expect(r.status).toBe(200);
    const emails = r.json.data.map((u: any) => u.email);
    expect(emails).toContain('student@a.test');
    expect(emails).not.toContain('student@b.test');
    expect(emails).not.toContain('admin@b.test');
  });

  it('foreign user id is a generic 404', async () => {
    const r = await api('GET', `/users/${U.studentB}`, { token: tokens.adminA.accessToken });
    expect(r.status).toBe(404);
    const own = await api('GET', `/users/${U.studentA}`, { token: tokens.adminA.accessToken });
    expect(own.status).toBe(200);
  });

  it('groups list contains only own center groups; foreign group is not accessible', async () => {
    const list = await api('GET', '/groups', { token: tokens.studentA.accessToken });
    const names = list.json.data.map((g: any) => g.name);
    expect(names).toContain('Group A');
    expect(names).not.toContain('Group B');
    const foreign = await api('GET', `/groups/${G.B}`, { token: tokens.studentA.accessToken });
    // C: cross-center IDs are a strict 404 (I4) — never 403/existence leaks.
    expect(foreign.status).toBe(404);
    expect(foreign.text).not.toContain('Group B');
  });

  it('payments list contains no foreign rows', async () => {
    const r = await api('GET', '/payments?year=2026&month=12', { token: tokens.adminA.accessToken });
    expect(r.status).toBe(200);
    expect(r.json.data.map((p: any) => p.studentId)).not.toContain(U.studentB);
    expect(r.text).not.toContain('777000');
  });

  it('attendance export with foreign groupId -> 404', async () => {
    const r = await api('GET', `/stats/export/attendance?groupId=${G.B}`, { token: tokens.adminA.accessToken });
    expect(r.status).toBe(404);
    expect(r.json.error.code).toBe('GROUP_NOT_FOUND');
  });

  it('dashboard contains no foreign data', async () => {
    const r = await api('GET', '/stats/dashboard', { token: tokens.adminA.accessToken });
    expect(r.status).toBe(200);
    expect(r.text).not.toContain('777000');
    expect(r.text).not.toContain('Student B');
  });

  it('settings are per-center (values and cache isolated)', async () => {
    const patch = await api('PATCH', '/settings', { token: tokens.adminA.accessToken, body: { monthlyFee: 333 } });
    expect(patch.status).toBe(200);
    const bSettings = await api('GET', '/settings', { token: tokens.adminB.accessToken });
    expect(bSettings.json.data.monthlyFee).toBe(222);
    const aSettings = await api('GET', '/settings', { token: tokens.adminA.accessToken });
    expect(aSettings.json.data.monthlyFee).toBe(333);
  });

  it('leaderboard: anon 401, center-scoped, foreign group 404', async () => {
    const anon = await api('GET', '/points/leaderboard');
    expect(anon.status).toBe(401);
    const board = await api('GET', '/points/leaderboard', { token: tokens.studentA.accessToken });
    expect(board.status).toBe(200);
    const names = board.json.data.map((x: any) => x.name);
    expect(names).toContain('Student A');
    expect(names).not.toContain('Student B');
    const foreign = await api('GET', `/points/leaderboard?groupId=${G.B}`, { token: tokens.studentA.accessToken });
    expect(foreign.status).toBe(404);
  });

  it('articles: anonymous sees library only; center sees library+own, never foreign', async () => {
    const anon = await api('GET', '/articles?limit=100');
    const anonTitles = anon.json.data.map((a: any) => a.title);
    expect(anonTitles).toContain('Library Article');
    expect(anonTitles).not.toContain('Article A');
    expect(anonTitles).not.toContain('Article B');

    const asA = await api('GET', '/articles?limit=100', { token: tokens.adminA.accessToken });
    const aTitles = asA.json.data.map((a: any) => a.title);
    expect(aTitles).toEqual(expect.arrayContaining(['Library Article', 'Article A']));
    expect(aTitles).not.toContain('Article B');

    const foreign = await api('GET', `/articles/${ART.B}`, { token: tokens.adminA.accessToken });
    expect(foreign.status).toBe(404);
    const anonForeign = await api('GET', `/articles/${ART.A}`);
    expect(anonForeign.status).toBe(404);
  });

  it('tests: center sees library+own; foreign test is 404; anon demo list is library-only', async () => {
    const asStudent = await api('GET', '/tests?limit=100', { token: tokens.studentA.accessToken });
    const titles = asStudent.json.data.map((t: any) => t.title);
    expect(titles).toContain('Library Test');
    expect(titles).toContain('Test A');
    expect(titles).not.toContain('Test B');

    const foreign = await api('GET', `/tests/${T.B}`, { token: tokens.studentA.accessToken });
    expect(foreign.status).toBe(404);

    const anonDemo = await api('GET', '/tests/demo/list');
    const demoTitles = anonDemo.json.data.map((t: any) => t.title);
    expect(demoTitles).toEqual(['Library Test']);
  });

  it('DTO/body foreign ids are rejected (purchases, broadcast, link-child)', async () => {
    const videoConfirm = await api('POST', `/videos/${VIDEO_LIB}/confirm-purchase`, {
      token: tokens.adminA.accessToken,
      body: { userId: U.studentB },
    });
    expect(videoConfirm.status).toBe(404);

    const mockConfirm = await api('POST', `/mock/exams/${EXAM_LIB}/confirm-purchase`, {
      token: tokens.adminA.accessToken,
      body: { userId: U.studentB },
    });
    expect(mockConfirm.status).toBe(404);

    const broadcast = await api('POST', '/notifications/broadcast', {
      token: tokens.adminA.accessToken,
      body: { audience: 'group', groupId: G.B, text: 'hello foreign group' },
    });
    expect(broadcast.status).toBe(404);
    expect(broadcast.json.error.code).toBe('GROUP_NOT_FOUND');

    const link = await api('POST', '/auth/link-child', {
      token: tokens.parentA.accessToken,
      body: { linkCode: 'BLINK001' },
    });
    expect(link.status).toBe(404);
  });

  it('platform mode: tenant endpoints 409; acting mode scopes to the chosen center', async () => {
    const platform = await api('GET', '/users?limit=5', { token: tokens.super.accessToken });
    expect(platform.status).toBe(409);
    expect(platform.json.error.code).toBe('CENTER_CONTEXT_REQUIRED');

    const actingA = await api('GET', '/users?limit=100', {
      token: tokens.super.accessToken,
      headers: { 'x-acting-center': A },
    });
    const emailsA = actingA.json.data.map((u: any) => u.email);
    expect(emailsA).toContain('student@a.test');
    expect(emailsA).not.toContain('student@b.test');

    const actingB = await api('GET', '/users?limit=100', {
      token: tokens.super.accessToken,
      headers: { 'x-acting-center': B },
    });
    const emailsB = actingB.json.data.map((u: any) => u.email);
    expect(emailsB).toContain('student@b.test');
    expect(emailsB).not.toContain('student@a.test');

    // Acting super_admin's OWN account stays readable (regression: me 404'd
    // because the center scoping hid the NULL-center row).
    const actingMe = await api('GET', '/auth/me', {
      token: tokens.super.accessToken,
      headers: { 'x-acting-center': A },
    });
    expect(actingMe.status).toBe(200);
    expect(actingMe.json.data.user.username).toBe('platform.root');
    expect(actingMe.json.data.user.role).toBe('super_admin');
  });

  it('non-super sending X-Acting-Center is ignored', async () => {
    const r = await api('GET', '/groups', {
      token: tokens.studentA.accessToken,
      headers: { 'x-acting-center': B },
    });
    const names = r.json.data.map((g: any) => g.name);
    expect(names).toContain('Group A');
    expect(names).not.toContain('Group B');
  });

  it('TenantService-scoped counts differ per center', async () => {
    const tenant = app.get(TenantService);
    const prisma = app.get(PrismaService);
    // async callbacks required (bare PrismaPromise escapes als.run — see TenantService note)
    const countA = await tenant.runInCenter(A, async () => prisma.studentProfile.count());
    const countB = await tenant.runInCenter(B, async () => prisma.studentProfile.count());
    expect(countA).toBe(2);
    expect(countB).toBe(1);
  });

  it('DB layer rejects cross-center relations, duplicates, isDemo-on-center, missing centerId', async () => {
    // Cross-center trigger: Attendance in A pointing at B's student.
    await expect(
      raw.attendance.create({
        data: {
          id: 'dd000000-0000-4000-8000-000000000001',
          centerId: A,
          studentId: U.studentB,
          groupId: G.A,
          date: new Date('2026-12-03'),
          state: 'present',
          markedById: U.teacherA,
          updatedAt: NOW,
        },
      }),
    ).rejects.toThrow(/cross-center|23514|P2010/);

    // Same email in another center (global unique).
    await expect(
      raw.user.create({
        data: {
          id: 'dd000000-0000-4000-8000-000000000002',
          name: 'Copy', centerId: B, username: 'testb.copy', email: 'student@a.test',
          passwordHash: 'x', role: 'student', updatedAt: NOW,
        } as any,
      }),
    ).rejects.toThrow(/P2002|unique/i);

    // Same username system-wide.
    await expect(
      raw.user.create({
        data: {
          id: 'dd000000-0000-4000-8000-000000000003',
          name: 'Copy2', centerId: B, username: 'testa.student', email: 'copy2@b.test',
          passwordHash: 'x', role: 'student', updatedAt: NOW,
        } as any,
      }),
    ).rejects.toThrow(/P2002|unique/i);

    // isDemo on a center row (CHECK, A9).
    await expect(
      raw.test.create({
        data: { id: 'dd000000-0000-4000-8000-000000000004', centerId: A, type: 'ielts', title: 'Bad Demo', isDemo: true } as any,
      }),
    ).rejects.toThrow(/23514|check|P2010/i);

    // Insert without centerId after §6.10 (NOT NULL, no default).
    await expect(
      raw.payment.create({
        data: {
          id: 'dd000000-0000-4000-8000-000000000005',
          studentId: U.studentA, month: 1, year: 2027, state: 'paid', updatedAt: NOW,
        } as any,
      }),
    ).rejects.toThrow(/centerId|23502|P2012|P2010/i);
  });

  it('CSV exports are center-scoped (students / payments / attendance)', async () => {
    const students = await api('GET', '/stats/export/students', { token: tokens.adminA.accessToken });
    expect(students.status).toBe(200);
    expect(students.text).toContain('student@a.test');
    expect(students.text).not.toContain('student@b.test');
    expect(students.text).not.toContain('Student B');

    const payments = await api('GET', '/stats/export/payments?year=2026&month=12', {
      token: tokens.adminA.accessToken,
    });
    expect(payments.status).toBe(200);
    expect(payments.text).toContain('111000');
    expect(payments.text).not.toContain('777000');

    const attendance = await api('GET', `/stats/export/attendance?groupId=${G.A}`, {
      token: tokens.adminA.accessToken,
    });
    expect(attendance.status).toBe(200);
    expect(attendance.text).toContain('Student A');
    expect(attendance.text).not.toContain('Student B');
  });

  it('game roster + CSV are center-scoped', async () => {
    const period = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}`;
    await raw.studentProfile.updateMany({
      where: { userId: { in: [U.studentA, U.studentB] } },
      data: { gameQualified: true, pointsPeriod: period, qualifiedAt: NOW },
    } as any);

    const roster = await api('GET', '/game/roster', { token: tokens.adminA.accessToken });
    expect(roster.status).toBe(200);
    const names = (roster.json.data.students ?? []).map((s: any) => s.name);
    expect(names).toContain('Student A');
    expect(names).not.toContain('Student B');

    const csv = await api('GET', '/game/roster/export', { token: tokens.adminA.accessToken });
    expect(csv.status).toBe(200);
    expect(csv.text).toContain('Student A');
    expect(csv.text).not.toContain('Student B');
  });

  it('per-center rollover uses each center settings and skips suspended centers', async () => {
    const game = app.get(GameService);
    const period = `${NOW.getFullYear()}-${String(NOW.getMonth() + 1).padStart(2, '0')}`;
    // Via API (not raw): the app settings cache must see the new value.
    const patchB = await api('PATCH', '/settings', {
      token: tokens.adminB.accessToken,
      body: { initialPoints: 777 },
    });
    expect(patchB.status).toBe(200);
    await raw.studentProfile.update({
      where: { userId: U.studentA },
      data: { pointsPeriod: '2020-05', currentPoints: 150, gameQualified: false },
    });
    await raw.studentProfile.update({
      where: { userId: U.studentB },
      data: { pointsPeriod: '2020-05', currentPoints: 500, gameQualified: false },
    });

    const rolled = await game.rolloverStale();
    expect(rolled).toBe(2);

    const a = await raw.studentProfile.findUnique({ where: { userId: U.studentA } });
    const b = await raw.studentProfile.findUnique({ where: { userId: U.studentB } });
    expect(a?.currentPoints).toBe(100); // Center A initialPoints
    expect(b?.currentPoints).toBe(777); // Center B initialPoints
    expect(a?.pointsPeriod).toBe(period);
    expect(b?.pointsPeriod).toBe(period);

    const archA = await raw.monthlyPointsArchive.findUnique({
      where: { studentId_year_month: { studentId: U.studentA, year: 2020, month: 5 } },
    });
    const archB = await raw.monthlyPointsArchive.findUnique({
      where: { studentId_year_month: { studentId: U.studentB, year: 2020, month: 5 } },
    });
    expect(archA?.points).toBe(150);
    expect(archB?.points).toBe(500);

    // Suspended center is skipped entirely.
    await raw.studentProfile.update({
      where: { userId: U.studentA },
      data: { pointsPeriod: '2020-06', currentPoints: 10 },
    });
    await raw.studentProfile.update({
      where: { userId: U.studentB },
      data: { pointsPeriod: '2020-06', currentPoints: 20 },
    });
    await raw.center.update({ where: { id: B }, data: { status: 'suspended' } });
    try {
      const rolled2 = await game.rolloverStale();
      expect(rolled2).toBe(1);
      const b2 = await raw.studentProfile.findUnique({ where: { userId: U.studentB } });
      expect(b2?.pointsPeriod).toBe('2020-06');
    } finally {
      await raw.center.update({ where: { id: B }, data: { status: 'active' } });
    }
  });

  it('mail audience counts only the caller center; foreign article audience 404', async () => {
    await raw.user.updateMany({
      where: { id: { in: [U.studentA, U.studentA2, U.studentB] } },
      data: { emailNewsOptIn: true } as any,
    });
    const aud = await api('GET', `/articles/${ART.A}/email/audience`, {
      token: tokens.adminA.accessToken,
    });
    expect(aud.status).toBe(200);
    expect(aud.json.data.totalRecipients).toBe(2);

    const foreign = await api('GET', `/articles/${ART.B}/email/audience`, {
      token: tokens.adminA.accessToken,
    });
    expect(foreign.status).toBe(404);
  });

  it('broadcast "all" creates notifications only in the caller center', async () => {
    const r = await api('POST', '/notifications/broadcast', {
      token: tokens.adminA.accessToken,
      body: { audience: 'all', text: 'hello A center' },
    });
    expect(r.status).toBe(200);
    const created = await raw.notification.findMany({ where: { text: 'hello A center' } });
    expect(created.length).toBeGreaterThan(0);
    expect(created.every((n) => n.centerId === A)).toBe(true);
  });

  it('telegram today/debtors buttons are center-scoped', async () => {
    await raw.user.update({ where: { id: U.adminA }, data: { telegramChatId: '111000111' } });
    await raw.user.update({ where: { id: U.adminB }, data: { telegramChatId: '222000222' } });
    await raw.user.update({ where: { id: U.studentA }, data: { telegramChatId: '333000333' } });

    const menu = app.get(TelegramMenuService);
    const tenant = app.get(TenantService);

    // B's admin chat is invisible inside A's context.
    const inA = await tenant.runInCenter(A, async () => menu.handleButton(222000222, BTN.today));
    expect(inA).toBe(false);
    // Same chat in its own center works (admin aggregates).
    const inB = await tenant.runInCenter(B, async () => menu.handleButton(222000222, BTN.debtors));
    expect(inB).toBe(true);
    // Student still cannot trigger admin aggregates (H-1, in-context).
    const studentToday = await tenant.runInCenter(A, async () =>
      menu.handleButton(333000333, BTN.today),
    );
    expect(studentToday).toBe(false);
  });

  it('$transaction client is tenant-scoped (counts and foreign create rejected)', async () => {
    const tenant = app.get(TenantService);
    const prisma = app.get(PrismaService);

    await tenant.runInCenter(A, async () => {
      const counts = await prisma.$transaction(async (tx) => ({
        students: await tx.studentProfile.count(),
        users: await tx.user.count(),
      }));
      expect(counts.students).toBe(2); // Center A profiles only (B has 1)

      // Foreign centerId inside a transaction is rejected by the extension.
      await expect(
        prisma.$transaction(async (tx) =>
          tx.user.create({
            data: {
              centerId: B,
              username: 'testa.txcopy',
              name: 'Tx Copy',
              passwordHash: 'x',
              role: 'student',
              updatedAt: NOW,
            } as any,
          }),
        ),
      ).rejects.toThrow();

      // Missing centerId inside a transaction is stamped with the context center.
      const created = await prisma.$transaction(async (tx) =>
        tx.user.create({
          data: {
            username: 'testa.txcreated',
            name: 'Tx Created',
            passwordHash: 'x',
            role: 'student',
            updatedAt: NOW,
          } as any,
        }),
      );
      expect(created.centerId).toBe(A);
      await raw.user.delete({ where: { id: created.id } });
    });
  });

  it('platform console: list/create centers, acting into the new center, suspend blocks login (support acting allowed)', async () => {
    const list = await api('GET', '/centers?limit=100', { token: tokens.super.accessToken });
    expect(list.status).toBe(200);
    const bySlug = new Map<string, any>(list.json.data.map((c: any) => [c.slug, c]));
    expect(bySlug.get('testa')?.counts?.student).toBe(2);
    expect(bySlug.get('testb')?.counts?.student).toBe(1);

    const create = await api('POST', '/centers', {
      token: tokens.super.accessToken,
      body: { name: 'Gamma Center', adminName: 'Gamma Admin', adminEmail: 'gamma@center.test' },
    });
    expect(create.status).toBe(201);
    const gamma = create.json.data.center;
    expect(gamma.slug).toBe('gammacenter');
    const creds = create.json.data.admin.credentials;
    expect(creds.username).toBe('gammacenter.admin');
    expect(creds.temporaryPassword).toHaveLength(10);

    const login = await api('POST', '/auth/login', {
      body: { identifier: creds.username, password: creds.temporaryPassword },
    });
    expect(login.status).toBe(200);

    const acting = await api('GET', '/users?limit=100', {
      token: tokens.super.accessToken,
      headers: { 'x-acting-center': gamma.id },
    });
    const emails = acting.json.data.map((u: any) => u.email);
    expect(emails).toContain('gamma@center.test');
    expect(emails).not.toContain('student@a.test');

    const suspend = await api('POST', `/centers/${gamma.id}/suspend`, {
      token: tokens.super.accessToken,
      body: { reason: 'isolation test' },
    });
    expect(suspend.status).toBe(201);
    expect(suspend.json.data.status).toBe('suspended');

    const blocked = await api('POST', '/auth/login', {
      body: { identifier: creds.username, password: creds.temporaryPassword },
    });
    expect(blocked.status).toBe(403);
    expect(blocked.json.error.code).toBe('CENTER_SUSPENDED');

    // A7: super_admin acting on the suspended center is allowed (support).
    const support = await api('GET', '/users?limit=100', {
      token: tokens.super.accessToken,
      headers: { 'x-acting-center': gamma.id },
    });
    expect(support.status).toBe(200);
  });

  it('suspended center blocks login, existing tokens and refresh immediately', async () => {
    await raw.center.update({ where: { id: B }, data: { status: 'suspended' } });
    try {
      const loginB = await api('POST', '/auth/login', { body: { email: 'student@b.test', password: 'Legacy123!' } });
      expect(loginB.status).toBe(403);
      expect(loginB.json.error.code).toBe('CENTER_SUSPENDED');

      const meB = await api('GET', '/auth/me', { token: tokens.studentB.accessToken });
      expect(meB.status).toBe(403);
      expect(meB.json.error.code).toBe('CENTER_SUSPENDED');

      const refreshB = await api('POST', '/auth/refresh', { body: { refreshToken: tokens.studentB.refreshToken } });
      expect(refreshB.status).toBe(403);
      expect(refreshB.json.error.code).toBe('CENTER_SUSPENDED');
    } finally {
      await raw.center.update({ where: { id: B }, data: { status: 'active' } });
    }
  });
});

async function seed(db: PrismaClient) {
  const user = (id: string, name: string, email: string, username: string, centerId: string | null, role: string) =>
    db.user.create({
      data: {
        id, name, email, username, centerId, emailVerifiedAt: NOW,
        passwordHash: PASSWORD_HASH, role: role as any, updatedAt: NOW, createdAt: NOW,
      } as any,
    });

  await db.center.createMany({
    data: [
      { id: A, slug: 'testa', name: 'Center A', updatedAt: NOW },
      { id: B, slug: 'testb', name: 'Center B', updatedAt: NOW },
    ] as any,
  });

  await user(U.super, 'Platform Root', 'root@platform.test', 'platform.root', null, 'super_admin');
  await user(U.adminA, 'Admin A', 'admin@a.test', 'testa.admin', A, 'admin');
  await user(U.teacherA, 'Teacher A', 'teacher@a.test', 'testa.teacher', A, 'teacher');
  await user(U.studentA, 'Student A', 'student@a.test', 'testa.student', A, 'student');
  await user(U.studentA2, 'Student A2', 'student2@a.test', 'testa.student2', A, 'student');
  await user(U.parentA, 'Parent A', 'parent@a.test', 'testa.parent', A, 'parent');
  await user(U.adminB, 'Admin B', 'admin@b.test', 'testb.admin', B, 'admin');
  await user(U.teacherB, 'Teacher B', 'teacher@b.test', 'testb.teacher', B, 'teacher');
  await user(U.studentB, 'Student B', 'student@b.test', 'testb.student', B, 'student');

  await db.group.createMany({
    data: [
      { id: G.A, centerId: A, name: 'Group A', teacherId: U.teacherA },
      { id: G.B, centerId: B, name: 'Group B', teacherId: U.teacherB },
    ] as any,
  });

  await db.studentProfile.createMany({
    data: [
      { userId: U.studentA, centerId: A, groupId: G.A, isApproved: true, currentPoints: 150, linkCode: 'ALINK001', pointsPeriod: '2026-12' },
      { userId: U.studentA2, centerId: A, groupId: G.A, isApproved: true, currentPoints: 90, linkCode: 'ALINK002', pointsPeriod: '2026-12' },
      { userId: U.studentB, centerId: B, groupId: G.B, isApproved: true, currentPoints: 500, linkCode: 'BLINK001', pointsPeriod: '2026-12' },
    ] as any,
  });
  await db.parentStudent.create({
    data: { centerId: A, parentUserId: U.parentA, studentId: U.studentA } as any,
  });

  await db.attendance.createMany({
    data: [
      { id: 'dd000000-0000-4000-8000-000000000010', centerId: A, studentId: U.studentA, groupId: G.A, date: new Date('2026-12-01'), state: 'present', markedById: U.teacherA, updatedAt: NOW },
      { id: 'dd000000-0000-4000-8000-000000000011', centerId: B, studentId: U.studentB, groupId: G.B, date: new Date('2026-12-01'), state: 'present', markedById: U.teacherB, updatedAt: NOW },
    ] as any,
  });
  await db.payment.createMany({
    data: [
      { id: 'dd000000-0000-4000-8000-000000000012', centerId: A, studentId: U.studentA, month: 12, year: 2026, state: 'paid', amount: 111000, updatedAt: NOW },
      { id: 'dd000000-0000-4000-8000-000000000013', centerId: B, studentId: U.studentB, month: 12, year: 2026, state: 'paid', amount: 777000, updatedAt: NOW },
    ] as any,
  });
  await db.pointsLog.createMany({
    data: [
      { id: 'dd000000-0000-4000-8000-000000000014', centerId: A, studentId: U.studentA, change: 10, reason: 'A points' },
      { id: 'dd000000-0000-4000-8000-000000000015', centerId: B, studentId: U.studentB, change: 10, reason: 'B points' },
    ] as any,
  });

  await db.test.createMany({
    data: [
      { id: T.lib, centerId: null, type: 'ielts', title: 'Library Test', isDemo: true, isActive: true },
      { id: T.A, centerId: A, type: 'ielts', title: 'Test A', isDemo: false, isActive: true },
      { id: T.B, centerId: B, type: 'ielts', title: 'Test B', isDemo: false, isActive: true },
    ] as any,
  });
  await db.question.create({
    data: { id: 'dd000000-0000-4000-8000-000000000016', testId: T.lib, section: 'reading', type: 'multiple_choice', prompt: 'Lib q?', correctAnswer: 'a' } as any,
  });
  await db.testAttempt.create({
    data: { id: 'dd000000-0000-4000-8000-000000000017', centerId: A, studentId: U.studentA, testId: T.lib, status: 'completed', questionOrder: [] } as any,
  });

  await db.mockExam.createMany({
    data: [
      { id: EXAM_LIB, centerId: null, type: 'ielts_academic', title: 'Library Exam', isPublished: true, isDemo: true, price: 0, updatedAt: NOW },
      { id: 'aa000000-0000-4000-8000-000000000040', centerId: A, type: 'ielts_academic', title: 'Exam A', isPublished: true, isDemo: false, price: 0, updatedAt: NOW },
    ] as any,
  });
  await db.mockAttempt.create({
    data: { id: 'dd000000-0000-4000-8000-000000000018', centerId: A, examId: EXAM_LIB, studentId: U.studentA, status: 'completed', mode: 'practice' } as any,
  });

  await db.videoLesson.create({
    data: { id: VIDEO_LIB, centerId: null, title: 'Library Video', price: 0, isFreeForApproved: true, fileKey: 'videos/lib.mp4' } as any,
  });
  await db.videoPurchase.create({
    data: { id: 'dd000000-0000-4000-8000-000000000019', centerId: A, userId: U.studentA, videoId: VIDEO_LIB, status: 'purchased', updatedAt: NOW } as any,
  });

  await db.article.createMany({
    data: [
      { id: ART.lib, centerId: null, title: 'Library Article', body: 'lib', category: 'news', tags: [], authorId: U.adminA, updatedAt: NOW },
      { id: ART.A, centerId: A, title: 'Article A', body: 'a', category: 'news', tags: [], authorId: U.adminA, updatedAt: NOW },
      { id: ART.B, centerId: B, title: 'Article B', body: 'b', category: 'news', tags: [], authorId: U.adminB, updatedAt: NOW },
    ] as any,
  });

  await db.setting.createMany({
    data: [
      { centerId: A, key: 'monthlyFee', value: 111 },
      { centerId: B, key: 'monthlyFee', value: 222 },
      { centerId: A, key: 'initialPoints', value: 100 },
      { centerId: B, key: 'initialPoints', value: 100 },
    ] as any,
  });

  await db.notification.createMany({
    data: [
      { id: 'dd000000-0000-4000-8000-00000000001a', centerId: A, userId: U.studentA, type: 'points', text: 'A notif' },
      { id: 'dd000000-0000-4000-8000-00000000001b', centerId: B, userId: U.studentB, type: 'points', text: 'B notif' },
    ] as any,
  });
}
