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

/**
 * RLS integration (§9.3): boots the app connected as the unprivileged
 * `proficio_app` role with RLS_MODE=enforce and pf_rls_config=enforce.
 * Proves policies filter rows at the DB layer even for unscoped raw
 * queries carrying a session tenant, shadow mode stays permissive, and
 * enforce fails closed without session settings.
 *
 * Runs only when TENANCY_INTEGRATION_DB_URL is set (same gate as the
 * isolation suite). Creates/drops its own database and the app role.
 */
const INTEGRATION_URL = process.env.TENANCY_INTEGRATION_DB_URL;
const TEST_DB = 'tenancy_rls_tmp';
const APP_USER = 'proficio_app';
const APP_PASS = 'rls-app-pass-123';
const PASSWORD_HASH = '$2a$10$H8ecLFkt.TI3ii7.ciV/1ukB5JRNSS4.NUwN1/o/t2b6UeqbI6G1.'; // Legacy123!
const NOW = new Date();

const A = 'aaaaaaaa-0000-4000-8000-00000000000a';
const B = 'bbbbbbbb-0000-4000-8000-00000000000b';

function dbUrlWith(db: string, user?: string, pass?: string): string {
  const u = new URL(INTEGRATION_URL as string);
  u.pathname = `/${db}`;
  if (user) u.username = user;
  if (pass) u.password = pass;
  return u.toString();
}

describe.skipIf(!INTEGRATION_URL)('RLS enforcement (integration, §9.3)', () => {
  let app: INestApplication;
  let base = '';
  let superRaw: PrismaClient;
  let appRaw: PrismaClient;
  let adminToken = '';

  async function api(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: {
        ...(opts.body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-json */
    }
    return { status: res.status, json, text };
  }

  async function scopedEmails(mode: string, centerId: string): Promise<(string | null)[]> {
    return appRaw.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        `SELECT set_config('app.mode', $1, true), set_config('app.center_id', $2, true), set_config('app.shadow_mode', $3, true)`,
        mode,
        centerId,
        mode,
      );
      const rows = await tx.user.findMany({ select: { email: true }, orderBy: { email: 'asc' } });
      return rows.map((r) => r.email);
    });
  }

  beforeAll(async () => {
    process.env.JWT_SECRET ??= 'ci-test-jwt-secret-0123456789abcdef';
    process.env.STREAM_TOKEN_SECRET ??= 'ci-test-stream-secret-0123456789ab';
    process.env.TELEGRAM_MODE = 'off';
    process.env.AUTH_REQUIRE_VERIFIED_EMAIL ??= 'true';
    process.env.RLS_MODE = 'enforce';

    const admin = new PrismaClient({ datasources: { db: { url: dbUrlWith('postgres') } } });
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`);
    await admin.$executeRawUnsafe(`CREATE DATABASE "${TEST_DB}"`);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${APP_USER}`);
    await admin.$executeRawUnsafe(
      `CREATE ROLE ${APP_USER} LOGIN PASSWORD '${APP_PASS}' NOSUPERUSER NOBYPASSRLS`,
    );
    await admin.$disconnect();

    execFileSync('npx', ['prisma', 'migrate', 'deploy'], {
      cwd: process.cwd(),
      env: { ...process.env, DATABASE_URL: dbUrlWith(TEST_DB) },
      shell: true,
      stdio: 'pipe',
    });

    superRaw = new PrismaClient({ datasources: { db: { url: dbUrlWith(TEST_DB) } } });
    await superRaw.$executeRawUnsafe(
      `GRANT CONNECT ON DATABASE "${TEST_DB}" TO ${APP_USER}`,
    );
    await superRaw.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO ${APP_USER}`);
    await superRaw.$executeRawUnsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP_USER}`,
    );
    await superRaw.$executeRawUnsafe(`UPDATE pf_rls_config SET mode = 'enforce'`);

    // Seed (superuser bypasses RLS).
    const user = (id: string, name: string, email: string, username: string, centerId: string | null, role: string) =>
      superRaw.user.create({
        data: {
          id, name, email, username, centerId, emailVerifiedAt: NOW,
          passwordHash: PASSWORD_HASH, role: role as any, updatedAt: NOW, createdAt: NOW,
        } as any,
      });
    await superRaw.center.createMany({
      data: [
        { id: A, slug: 'rlsa', name: 'RLS A', updatedAt: NOW },
        { id: B, slug: 'rlsb', name: 'RLS B', updatedAt: NOW },
      ] as any,
    });
    await user('c0000000-0000-4000-8000-000000000001', 'Platform Root', 'root@rls.test', 'platform.root', null, 'super_admin');
    await user('a0000000-0000-4000-8000-0000000000a1', 'Admin A', 'admin@rlsa.test', 'rlsa.admin', A, 'admin');
    await user('a0000000-0000-4000-8000-0000000000a3', 'Student A', 'student@rlsa.test', 'rlsa.student', A, 'student');
    await user('b0000000-0000-4000-8000-0000000000b1', 'Admin B', 'admin@rlsb.test', 'rlsb.admin', B, 'admin');
    await user('b0000000-0000-4000-8000-0000000000b3', 'Student B', 'student@rlsb.test', 'rlsb.student', B, 'student');
    await superRaw.group.create({
      data: { id: 'aa000000-0000-4000-8000-000000000001', centerId: A, name: 'RLS Group A', teacherId: 'a0000000-0000-4000-8000-0000000000a1' } as any,
    });
    await superRaw.studentProfile.create({
      data: {
        userId: 'a0000000-0000-4000-8000-0000000000a3', centerId: A,
        groupId: 'aa000000-0000-4000-8000-000000000001', isApproved: true,
        currentPoints: 150, linkCode: 'RLSALINK', pointsPeriod: '2020-05',
      } as any,
    });

    // App connects as the unprivileged role.
    const appUrl = dbUrlWith(TEST_DB, APP_USER, APP_PASS);
    process.env.DATABASE_URL = appUrl;
    appRaw = new PrismaClient({ datasources: { db: { url: appUrl } } });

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

    const login = await api('POST', '/auth/login', {
      body: { email: 'admin@rlsa.test', password: 'Legacy123!' },
    });
    if (login.status !== 200) throw new Error(`RLS login failed: ${login.text}`);
    adminToken = login.json.data.accessToken;
  }, 300_000);

  afterAll(async () => {
    await app?.close().catch(() => undefined);
    await appRaw?.$disconnect().catch(() => undefined);
    await superRaw?.$disconnect().catch(() => undefined);
    const admin = new PrismaClient({ datasources: { db: { url: dbUrlWith('postgres') } } });
    await admin.$executeRawUnsafe(`DROP DATABASE IF EXISTS "${TEST_DB}" WITH (FORCE)`).catch(() => undefined);
    await admin.$executeRawUnsafe(`DROP ROLE IF EXISTS ${APP_USER}`).catch(() => undefined);
    await admin.$disconnect();
    delete process.env.RLS_MODE;
  }, 60_000);

  it('app login + users list work under enforce as proficio_app', async () => {
    expect(adminToken).toBeTruthy();
    const r = await api('GET', '/users?limit=100', { token: adminToken });
    expect(r.status).toBe(200);
    const emails = r.json.data.map((u: any) => u.email);
    expect(emails).toContain('student@rlsa.test');
    expect(emails).not.toContain('student@rlsb.test');
    expect(emails).not.toContain('root@rls.test');
  });

  it('raw app-role queries are filtered by session tenant (DB layer)', async () => {
    const emailsA = await scopedEmails('center', A);
    expect(emailsA).toContain('admin@rlsa.test');
    expect(emailsA).toContain('student@rlsa.test');
    expect(emailsA).not.toContain('admin@rlsb.test');
    expect(emailsA).not.toContain('root@rls.test');

    const platformEmails = await scopedEmails('platform', '');
    expect(platformEmails).toEqual(['root@rls.test']);
  });

  it('enforce fails closed without session settings', async () => {
    const rows = await appRaw.$transaction(async (tx) => {
      return tx.user.findMany({ select: { email: true } });
    });
    expect(rows).toHaveLength(0);
  });

  it('shadow mode is permissive (would-be violations logged, rows visible)', async () => {
    await superRaw.$executeRawUnsafe(`UPDATE pf_rls_config SET mode = 'shadow'`);
    try {
      const rows = await appRaw.user.findMany({ select: { email: true } });
      const emails = rows.map((r) => r.email);
      expect(emails).toContain('admin@rlsb.test');
      expect(emails).toContain('root@rls.test');
    } finally {
      await superRaw.$executeRawUnsafe(`UPDATE pf_rls_config SET mode = 'enforce'`);
    }
  });

  it('per-center rollover works under enforce (nested tx path)', async () => {
    const game = app.get(GameService);
    // Boot-time onModuleInit already rolled the seeded stale profile;
    // reset it so this explicit call exercises the path under enforce.
    await superRaw.studentProfile.update({
      where: { userId: 'a0000000-0000-4000-8000-0000000000a3' },
      data: { pointsPeriod: '2020-05', currentPoints: 150 } as any,
    });
    const rolled = await game.rolloverStale();
    expect(rolled).toBeGreaterThanOrEqual(1);
    const profile = await superRaw.studentProfile.findUnique({
      where: { userId: 'a0000000-0000-4000-8000-0000000000a3' },
    });
    expect(profile?.currentPoints).toBe(100); // no settings rows seeded -> code default
    expect(profile?.pointsPeriod).not.toBe('2020-05');
  });
});
