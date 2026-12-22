import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { EmailTokenType, Prisma, User } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'crypto';
import { AppException } from '../common/app.exception';
import {
  describeDevice,
  hashDevice,
  hashIp,
  maskIp,
  RequestMeta,
} from '../common/request-meta';
import { AuthUser } from '../common/types';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantService } from '../tenancy/tenant.service';
import { AuditService } from '../audit/audit.service';
import {
  EMAIL_VERIFY_TTL_MS,
  EmailTokenService,
  PASSWORD_RESET_TTL_MS,
} from '../mail/email-token.service';
import { MailService } from '../mail/mail.service';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { IdentityService } from './identity.service';
import { exchangeGoogleIdentity, getGoogleOAuthConfig } from './google-oauth';
import {
  ChangePasswordDto,
  DesktopAuthorizeDto,
  DesktopExchangeDto,
  ForgotPasswordDto,
  GoogleLoginDto,
  LinkChildDto,
  LoginDto,
  NotificationPrefsDto,
  RefreshDto,
  ResetPasswordDto,
  SetEmailDto,
  UpdateMeDto,
  VerifyEmailDto,
} from './dto/auth.dto';

const LINK_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const DUMMY_PASSWORD_HASH = '$2a$10$S0DkiNylcFUhAIuwhOeOz.jS/i48bFSlu6E0mrcE/jVrZ9Ph9i6Zy';
/** Desktop kirish kodining yashash muddati (daqiqa) */
const DESKTOP_CODE_TTL_MIN = 5;
/** Desktop deep-link manzili — faqat shu manzil(lar)ga yo'naltiriladi */
const DEFAULT_DESKTOP_CALLBACK = 'proficio-exam://auth/callback';
/**
 * Endi-yaqin bekor qilingan refresh tokenni qayta ishlatish oilani o'chirmaydi —
 * parallel so'rovlar (masalan expiry paytidagi React Query partiyasi) bitta
 * tokenni bir vaqtda yuborishi mumkin. Shu vaqt oynasidan keyingi reuse —
 * o'g'irlangan token belgisi sifatida oilani to'liq bekor qiladi.
 */
const REFRESH_REUSE_GRACE_MS = 15_000;

function allowedDesktopRedirects(config: ConfigService): string[] {
  const raw = config.get<string>('DESKTOP_REDIRECT_URIS') ?? '';
  const list = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return list.length > 0 ? list : [DEFAULT_DESKTOP_CALLBACK];
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly emailTokens: EmailTokenService,
    private readonly tenant: TenantService,
    private readonly identity: IdentityService,
  ) {}

  // Per-identifier login failure limiter (§7.2): in-memory (single-process
  // backend like the mail outbox); scaling out needs a shared store.
  // Keyed by sha256(identifier|ip); identical for existing/non-existing ids.
  private loginFailures = new Map<string, { count: number; windowStart: number }>();
  private static readonly LOGIN_FAILURE_LIMIT = 10;
  private static readonly LOGIN_FAILURE_WINDOW_MS = 15 * 60 * 1000;

  private contextForUser(user: { centerId: string | null }): TenantContext {
    return user.centerId
      ? { mode: 'center', centerId: user.centerId, actorIsPlatform: false }
      : { mode: 'platform' };
  }

  /**
   * Public token flows (verify/reset): load the user in system scope.
   * Callers then wrap their scoped work in runWithContext(contextForUser)
   * — an explicit als.run boundary, unlike enterWith which does not
   * reliably survive threadpool awaits (bcrypt) mid-handler.
   */
  /**
   * Platform / acting own-account operations (me/updateMe/changePassword/
   * notificationPrefs): the platform super_admin has no center of their
   * own, so USER/DIRECT models throw 409 (platform) or hide the
   * NULL-center row (acting) by design — but their OWN account must stay
   * readable/writable. Runs system-scoped strictly by the guard-verified
   * auth.id (allowlisted 'auth-me-platform').
   */
  private ownAccount<T>(fn: () => Promise<T>): Promise<T> {
    const ctx = this.tenant.current();
    // Acting platform owner (center mode + actorIsPlatform): own-account
    // rows belong to the NULL-center super_admin, which the center-scoped
    // extension hides (GET /auth/me returned 404 USER_NOT_FOUND while
    // acting, breaking the whole app shell). Same system-scope treatment
    // as pure platform mode, strictly by guard-verified auth.id.
    if (ctx?.mode === 'platform' || (ctx?.mode === 'center' && ctx.actorIsPlatform)) {
      return this.tenant.runAsSystem('auth-me-platform', async () => fn());
    }
    return fn();
  }

  /**
   * Run own-account writes for a DB-loaded user (token flows): center users
   * in their center context; the platform owner (centerId NULL) in system
   * scope — USER writes throw CENTER_CONTEXT_REQUIRED in platform mode,
   * which broke password reset / email verify for super_admin.
   */
  private runForUser<T>(user: { centerId: string | null }, fn: () => Promise<T>): Promise<T> {
    return user.centerId
      ? this.tenant.runWithContext(this.contextForUser(user), async () => fn())
      : this.tenant.runAsSystem('auth-me-platform', async () => fn());
  }

  private async loadUserSystem(userId: string): Promise<User | null> {
    // NOTE: callback must be an async function — a bare PrismaPromise return
    // defers execution until awaited outside als.run and loses the context.
    return this.tenant.runAsSystem('auth-login-lookup', async () =>
      this.prisma.user.findUnique({ where: { id: userId } }),
    );
  }

  /** Per-user verified-email gate flag (§7.2): only users who actually have
   *  an unverified email are gated; no-email accounts never are. */
  private emailVerificationRequiredFor(user: Pick<User, 'email' | 'emailVerifiedAt'>): boolean {
    return (
      (this.config.get<string>('AUTH_REQUIRE_VERIFIED_EMAIL') ?? '').trim().toLowerCase() ===
        'true' &&
      user.email != null &&
      user.emailVerifiedAt === null
    );
  }

  private toPublicUser(
    user: User & {
      center?: {
        id: string;
        name: string;
        slug: string;
        status?: string;
        timezone?: string;
        locale?: string;
        phone?: string | null;
        address?: string | null;
        telegramUrl?: string | null;
        instagramUrl?: string | null;
        logoKey?: string | null;
        setupCompletedAt?: Date | null;
      } | null;
    },
  ) {
    return {
      id: user.id,
      name: user.name,
      username: user.username,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      pendingEmail: user.pendingEmail,
      role: user.role,
      mustChangePassword: user.mustChangePassword,
      center: user.center
        ? {
            id: user.center.id,
            name: user.center.name,
            slug: user.center.slug,
            // Phase 4 (§8.4/§8.6): branding + onboarding wizard read these.
            status: user.center.status ?? null,
            timezone: user.center.timezone ?? null,
            locale: user.center.locale ?? null,
            phone: user.center.phone ?? null,
            address: user.center.address ?? null,
            telegramUrl: user.center.telegramUrl ?? null,
            instagramUrl: user.center.instagramUrl ?? null,
            logoUrl:
              user.centerId && user.center.logoKey
                ? `/api/backend/centers/${user.centerId}/logo`
                : null,
            setupCompletedAt: user.center.setupCompletedAt ?? null,
          }
        : null,
      emailVerificationRequired: this.emailVerificationRequiredFor(user),
      createdAt: user.createdAt,
    };
  }

  private loginFailureKey(identifier: string, ip: string): string {
    return createHash('sha256').update(`${identifier}|${ip}`).digest('hex');
  }

  private assertLoginNotLimited(key: string): void {
    const entry = this.loginFailures.get(key);
    if (!entry) return;
    if (Date.now() - entry.windowStart >= AuthService.LOGIN_FAILURE_WINDOW_MS) {
      this.loginFailures.delete(key);
      return;
    }
    if (entry.count >= AuthService.LOGIN_FAILURE_LIMIT) {
      throw new AppException(
        'LOGIN_RATE_LIMITED',
        'Juda ko\'p urinish. 15 daqiqadan keyin qayta urining',
        429,
      );
    }
  }

  private recordLoginFailure(key: string): void {
    const now = Date.now();
    const entry = this.loginFailures.get(key);
    if (!entry || now - entry.windowStart >= AuthService.LOGIN_FAILURE_WINDOW_MS) {
      // Opportunistic prune so the map cannot grow unboundedly.
      if (this.loginFailures.size > 10_000) {
        for (const [k, v] of this.loginFailures) {
          if (now - v.windowStart >= AuthService.LOGIN_FAILURE_WINDOW_MS) {
            this.loginFailures.delete(k);
          }
        }
      }
      this.loginFailures.set(key, { count: 1, windowStart: now });
      return;
    }
    entry.count++;
  }

  /** O'qiladigan, takrorlanmas 8 belgili bog'lash kodi */
  static generateLinkCode(): string {
    let out = '';
    for (let i = 0; i < 8; i++) out += LINK_CHARS[randomInt(LINK_CHARS.length)];
    return out;
  }

  private async uniqueLinkCode(tx: Prisma.TransactionClient): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const code = AuthService.generateLinkCode();
      const exists = await tx.studentProfile.findUnique({ where: { linkCode: code } });
      if (!exists) return code;
    }
    throw new AppException('LINK_CODE_GENERATION_FAILED', 'Kod yaratib bo\'lmadi, qayta urinib ko\'ring', 500);
  }

  /** Exactly one of identifier/email (email = deprecated alias); see LoginDto. */
  private resolveIdentifier(dto: { identifier?: string; email?: string }): string {
    const identifier = dto.identifier?.trim() ?? '';
    const email = dto.email?.trim() ?? '';
    if (identifier && email) {
      throw new AppException('VALIDATION_ERROR', 'Login yoki emaildan faqat bittasini kiriting', 400);
    }
    if (!identifier && !email) {
      throw new AppException('VALIDATION_ERROR', 'Login yoki email kiriting', 400);
    }
    return this.identity.normalizeIdentifier(identifier || email);
  }

  private findLoginUser(identifier: string) {
    // Email — asosiy identifikator. Saqlangan manzillar normalizeEmail bilan
    // kichik harflarda yoziladi; eski aralash-harfli yozuvlar uchun ham
    // insensitiv qidiruv ishlatamiz (unique maydon shu sababli findFirst).
    // System-scoped credential lookup (allowlisted): the account (and its
    // center) is resolved before any tenant context exists.
    return this.tenant.runAsSystem('auth-login-lookup', async () =>
      this.prisma.user.findFirst({
        where: identifier.includes('@')
          ? { email: { equals: identifier, mode: 'insensitive' } }
          : { username: { equals: identifier, mode: 'insensitive' } },
        include: {
          center: {
            select: {
              id: true, name: true, slug: true, status: true, timezone: true, locale: true,
              phone: true, address: true, telegramUrl: true, instagramUrl: true,
              logoKey: true, setupCompletedAt: true,
            },
          },
        },
      }),
    );
  }

  async login(dto: LoginDto, meta?: RequestMeta) {
    // Phase 3 (§7.2): identifier is username or email (case-insensitive);
    // `email` remains as a deprecated alias for installed pf-tauri builds.
    const identifier = this.resolveIdentifier(dto);
    const failureKey = this.loginFailureKey(identifier, meta?.ip ?? 'unknown');
    this.assertLoginNotLimited(failureKey);
    const user = await this.findLoginUser(identifier);
    if (!user) {
      await bcrypt.compare(dto.password, DUMMY_PASSWORD_HASH);
      this.recordLoginFailure(failureKey);
      throw new AppException('INVALID_CREDENTIALS', "Login yoki parol noto'g'ri", 401);
    }
    if (!user.isActive) {
      await bcrypt.compare(dto.password, user.passwordHash);
      throw new AppException('USER_DEACTIVATED', 'Akkaunt bloklangan. Administratsiyaga murojaat qiling', 403);
    }
    if (user.center?.status === 'suspended') {
      await bcrypt.compare(dto.password, user.passwordHash);
      throw new AppException('CENTER_SUSPENDED', 'Bu markaz to\'xtatilgan', 403);
    }
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      this.recordLoginFailure(failureKey);
      throw new AppException('INVALID_CREDENTIALS', "Login yoki parol noto'g'ri", 401);
    }
    this.loginFailures.delete(failureKey);
    // Authenticated: run scoped follow-ups inside the DB-derived context
    // via an explicit als.run boundary (see loadUserSystem note).
    return this.tenant.runWithContext(this.contextForUser(user), async () => {
      void this.recordLogin(user, meta);
      const tokens = await this.issueTokens(user);
      return { user: this.toPublicUser(user), ...tokens };
    });
  }

  googleConfig() {
    const config = getGoogleOAuthConfig(this.config);
    return config ? { clientId: config.clientId, redirectUri: config.redirectUri } : null;
  }

  async googleLogin(dto: GoogleLoginDto, meta?: RequestMeta) {
    const { email, subject } = await exchangeGoogleIdentity(this.config, dto);
    const user = await this.findLoginUser(email);
    const accountError = () => new AppException(
      'GOOGLE_ACCOUNT_UNAVAILABLE',
      'Google emailingizni tasdiqlangan Proficio hisobingizga ulang',
      403,
    );
    // Accounts are provisioned by centers. Link only the existing, verified
    // local email, and require the same immutable Google subject thereafter.
    if (!user?.emailVerifiedAt || (user.googleSubject && user.googleSubject !== subject)) {
      throw accountError();
    }
    if (!user.isActive) {
      throw new AppException('USER_DEACTIVATED', 'Akkaunt bloklangan. Administratsiyaga murojaat qiling', 403);
    }
    if (user.center?.status === 'suspended') {
      throw new AppException('CENTER_SUSPENDED', 'Bu markaz to\'xtatilgan', 403);
    }

    return this.runForUser(user, async () => {
      // Atomically guard the email and subject against concurrent sign-ins or
      // email changes. A unique subject can belong to only one Proficio user.
      try {
        const claim = await this.prisma.user.updateMany({
          where: {
            id: user.id,
            email: user.email,
            emailVerifiedAt: { not: null },
            isActive: true,
            OR: [{ googleSubject: null }, { googleSubject: subject }],
          },
          data: { googleSubject: subject },
        });
        if (claim.count !== 1) throw accountError();
      } catch (error) {
        if (this.isUniqueError(error)) throw accountError();
        throw error;
      }
      void this.recordLogin(user, meta);
      const tokens = await this.issueTokens(user);
      return { user: this.toPublicUser(user), ...tokens };
    });
  }

  async refresh(dto: RefreshDto) {
    // System-scoped rotation (allowlisted): token-hash lookup precedes any
    // tenant context; suspended centers are rejected inside the transaction.
    return this.tenant.runAsSystem('auth-refresh-lookup', async () => this.refreshInternal(dto));
  }

  private async refreshInternal(dto: RefreshDto) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const row = await tx.refreshToken.findUnique({
        where: { tokenHash: this.hashToken(dto.refreshToken) },
        include: { user: { include: { center: true } } },
      });
      if (!row || row.expiresAt < new Date() || !row.user.isActive) return { kind: 'invalid' as const };
      if (row.user.center?.status === 'suspended') {
        throw new AppException('CENTER_SUSPENDED', 'Bu markaz to\'xtatilgan', 403);
      }
      const now = new Date();
      if (row.revokedAt) {
        // Yaqinda (parallel so'rov) bekor qilingan token — oila bekor qilinmaydi:
        // g'olib so'rov allaqachon yangi juftlik chiqargan, yutqazgan shunchaki rad etiladi.
        // Eskirgan bekor qilingan tokenni qayta ishlatish — o'g'irlik belgisi, oilani o'chiramiz.
        if (now.getTime() - row.revokedAt.getTime() <= REFRESH_REUSE_GRACE_MS) {
          return { kind: 'invalid' as const };
        }
        await tx.refreshToken.updateMany({
          where: { userId: row.userId, familyId: row.familyId },
          data: { revokedAt: now },
        });
        return { kind: 'reuse' as const };
      }
      // Atomik claim: faqat bitta parallel so'rov rotation huquqini oladi.
      const claim = await tx.refreshToken.updateMany({
        where: { id: row.id, revokedAt: null },
        data: { revokedAt: now },
      });
      if (claim.count !== 1) return { kind: 'invalid' as const };
      const accessToken = await this.jwt.signAsync({ sub: row.userId, role: row.user.role });
      const refreshToken = randomBytes(48).toString('base64url');
      const rawDays = parseInt(this.config.get<string>('JWT_REFRESH_TTL_DAYS') ?? '30', 10);
      const days = Number.isFinite(rawDays) && rawDays > 0 ? rawDays : 30;
      await tx.refreshToken.create({
        data: {
          userId: row.userId,
          tokenHash: this.hashToken(refreshToken),
          familyId: row.familyId || randomUUID(),
          expiresAt: new Date(now.getTime() + days * 86_400_000),
        },
      });
      return { kind: 'ok' as const, accessToken, refreshToken };
    });
    if (outcome.kind === 'invalid') {
      throw new AppException('INVALID_REFRESH_TOKEN', 'Sessiya muddati tugagan — qaytadan kiring', 401);
    }
    if (outcome.kind === 'reuse') {
      throw new AppException('SESSION_EXPIRED', 'Sessiya xavfsizlik sababli bekor qilindi — qaytadan kiring', 401);
    }
    return { accessToken: outcome.accessToken, refreshToken: outcome.refreshToken };
  }

  async logout(userId: string, refreshToken?: string) {
    if (refreshToken) {
      await this.prisma.refreshToken.deleteMany({
        where: { userId, tokenHash: this.hashToken(refreshToken) },
      });
    } else {
      await this.prisma.refreshToken.deleteMany({ where: { userId } });
    }
    return { loggedOut: true };
  }

  /**
   * Desktop (Tauri) uchun bir martalik kirish kodi yaratish.
   * Web sahifa chaqiradi (o'quvchi sessiyasi bilan) — kod deep-link orqali
   * desktopga uzatiladi va `/auth/desktop/exchange` da sessiyaga almashadi.
   */
  async authorizeDesktop(user: AuthUser, dto: DesktopAuthorizeDto) {
    if (!allowedDesktopRedirects(this.config).includes(dto.redirect)) {
      throw new AppException('INVALID_REDIRECT', 'Ruxsat etilmagan qaytish manzili', 400);
    }
    const dbUser = await this.prisma.user.findUnique({ where: { id: user.id } });
    if (!dbUser || !dbUser.isActive) {
      throw new AppException('USER_DEACTIVATED', 'Akkaunt bloklangan. Administratsiyaga murojaat qiling', 403);
    }
    if (dbUser.role !== 'student') {
      throw new AppException('NOT_A_STUDENT', 'Desktop ilova faqat o\u2018quvchilar uchun', 403);
    }
    const code = randomBytes(32).toString('base64url');
    const now = new Date();
    await this.prisma.desktopAuthCode.create({
      data: {
        userId: dbUser.id,
        codeHash: this.hashToken(code),
        codeChallenge: dto.codeChallenge,
        deviceId: dto.deviceId,
        state: dto.state,
        expiresAt: new Date(now.getTime() + DESKTOP_CODE_TTL_MIN * 60_000),
      },
    });
    // Muddati o'tgan kodlarni tozalash
    await this.prisma.desktopAuthCode.deleteMany({
      where: { userId: dbUser.id, expiresAt: { lt: now } },
    });
    return {
      code,
      state: dto.state,
      expiresAt: new Date(now.getTime() + DESKTOP_CODE_TTL_MIN * 60_000).toISOString(),
    };
  }

  /**
   * Desktop kirish kodini sessiya tokenlariga almashtirish (PKCE-S256).
   * Kod bir martalik: muvaffaqiyatli (va muvaffaqiyatsiz urinishdan keyin ham
   * qayta ishlatib bo'lmaydi — topilsa darhol `usedAt` qo'yiladi).
   */
  async exchangeDesktopCode(dto: DesktopExchangeDto) {
    // System-scoped (allowlisted): PKCE exchange by hashed code is a public
    // credential flow that precedes any tenant context.
    return this.tenant.runAsSystem('auth-desktop-exchange', async () =>
      this.exchangeDesktopCodeInternal(dto),
    );
  }

  private async exchangeDesktopCodeInternal(dto: DesktopExchangeDto) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      const row = await tx.desktopAuthCode.findUnique({
        where: { codeHash: this.hashToken(dto.code) },
        include: { user: { include: { center: true } } },
      });
      if (!row) return { kind: 'invalid' as const };
      if (row.usedAt) return { kind: 'used' as const };
      if (row.expiresAt < new Date()) return { kind: 'expired' as const };
      // Atomik claim — kodni kuydiramiz (keyingi tekshiruvlar xato bo'lsa ham):
      // parallel ikkita exchange faqat bittasi o'tishi mumkin.
      const claim = await tx.desktopAuthCode.updateMany({
        where: { id: row.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claim.count !== 1) return { kind: 'used' as const };
      if (row.deviceId !== dto.deviceId) return { kind: 'device' as const };
      if (!this.verifyChallenge(dto.verifier, row.codeChallenge)) {
        return { kind: 'verifier' as const };
      }
      if (!row.user.isActive) return { kind: 'deactivated' as const };
      if (row.user.center?.status === 'suspended') return { kind: 'suspended' as const };
      if (row.user.role !== 'student') return { kind: 'role' as const };
      return { kind: 'ok' as const, user: row.user };
    });
    switch (outcome.kind) {
      case 'invalid':
        throw new AppException('INVALID_DESKTOP_CODE', 'Desktop kodi noto\u2018g\u2018ri', 401);
      case 'used':
        throw new AppException('DESKTOP_CODE_USED', 'Desktop kodi allaqachon ishlatilgan', 401);
      case 'expired':
        throw new AppException('DESKTOP_CODE_EXPIRED', 'Desktop kodi muddati o\u2018tgan — qaytadan urinib ko\u2018ring', 401);
      case 'device':
        throw new AppException('DEVICE_MISMATCH', 'Kod boshqa qurilma uchun yaratilgan', 400);
      case 'verifier':
        throw new AppException('INVALID_VERIFIER', 'Xavfsizlik tekshiruvi o\u2018tmadi', 401);
      case 'deactivated':
        throw new AppException('USER_DEACTIVATED', 'Akkaunt bloklangan. Administratsiyaga murojaat qiling', 403);
      case 'suspended':
        throw new AppException('CENTER_SUSPENDED', 'Bu markaz to\'xtatilgan', 403);
      case 'role':
        throw new AppException('NOT_A_STUDENT', 'Desktop ilova faqat o\u2018quvchilar uchun', 403);
    }
    const tokens = await this.issueTokens(outcome.user);
    return { user: this.toPublicUser(outcome.user), ...tokens };
  }

  /** PKCE-S256: BASE64URL(SHA256(verifier)) === codeChallenge (constant-time) */
  private verifyChallenge(verifier: string, challenge: string): boolean {
    const digest = createHash('sha256').update(verifier, 'utf8').digest();
    let expected: Buffer;
    try {
      expected = Buffer.from(challenge, 'base64url');
    } catch {
      return false;
    }
    if (expected.length !== digest.length) return false;
    return timingSafeEqual(digest, expected);
  }

  /** Ota-ona farzandini "bog'lash kodi" orqali ulaydi */
  async linkChild(parent: AuthUser, dto: LinkChildDto) {
    const profile = await this.prisma.studentProfile.findUnique({
      where: { linkCode: dto.linkCode.trim().toUpperCase() },
      include: { user: true, group: true },
    });
    if (!profile) {
      throw new AppException('INVALID_LINK_CODE', "Bog'lash kodi noto'g'ri", 404);
    }
    await this.prisma.parentStudent.upsert({
      where: {
        parentUserId_studentId: { parentUserId: parent.id, studentId: profile.userId },
      },
      update: {},
      create: { parentUserId: parent.id, studentId: profile.userId, centerId: profile.centerId },
    });
    return {
      child: {
        studentId: profile.userId,
        name: profile.user.name,
        email: profile.user.email,
        groupId: profile.groupId,
        groupName: profile.group?.name ?? null,
        isApproved: profile.isApproved,
        currentPoints: profile.currentPoints,
      },
    };
  }

  /** Joriy foydalanuvchi profili — frontend sahifa yangilanganda ishlatadi */
  async me(auth: AuthUser) {
    return this.ownAccount(() => this.meInternal(auth));
  }

  private async meInternal(auth: AuthUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: auth.id },
      include: {
        center: {
          select: {
            id: true, name: true, slug: true, status: true, timezone: true, locale: true,
            phone: true, address: true, telegramUrl: true, instagramUrl: true,
            logoKey: true, setupCompletedAt: true,
          },
        },
      },
    });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);

    const unreadNotifications = await this.prisma.notification.count({
      where: { userId: user.id, read: false },
    });

    let profile: unknown = null;
    if (user.role === 'student') {
      const p = await this.prisma.studentProfile.findUnique({
        where: { userId: user.id },
        include: { group: { select: { id: true, name: true } } },
      });
      if (p) {
        profile = {
          isApproved: p.isApproved,
          groupId: p.groupId,
          groupName: p.group?.name ?? null,
          currentPoints: p.currentPoints,
          linkCode: p.linkCode,
        };
      }
    } else if (user.role === 'parent') {
      const links = await this.prisma.parentStudent.findMany({
        where: { parentUserId: user.id },
        include: {
          student: { include: { user: true, group: { select: { id: true, name: true } } } },
        },
      });
      profile = {
        children: links.map((l) => ({
          studentId: l.studentId,
          name: l.student.user.name,
          groupId: l.student.groupId,
          groupName: l.student.group?.name ?? null,
          isApproved: l.student.isApproved,
          currentPoints: l.student.currentPoints,
        })),
      };
    } else if (user.role === 'teacher') {
      const groups = await this.prisma.group.findMany({
        where: { teacherId: user.id },
        include: { _count: { select: { students: true } } },
      });
      profile = {
        groups: groups.map((g) => ({
          id: g.id,
          name: g.name,
          studentsCount: g._count.students,
        })),
      };
    }

    return {
      user: {
        ...this.toPublicUser(user),
        emailSecurityAlerts: user.emailSecurityAlerts,
        emailNewsOptIn: user.emailNewsOptIn,
        locale: user.locale,
      },
      profile,
      unreadNotifications,
      telegramLinked: Boolean(user.telegramChatId),
      emailVerificationRequired: this.emailVerificationRequiredFor(user),
    };
  }

  /** O'z ismini tahrirlash — barcha rollar uchun (profil sahifasi) */
  async updateMe(auth: AuthUser, dto: UpdateMeDto) {
    return this.ownAccount(() => this.updateMeInternal(auth, dto));
  }

  private async updateMeInternal(auth: AuthUser, dto: UpdateMeDto) {
    const name = dto.name.trim().replace(/\s+/g, ' ');
    if (name.length < 2 || name.length > 100) {
      throw new AppException('VALIDATION_ERROR', 'Ism 2 dan 100 belgigacha bo‘lishi kerak', 400);
    }
    const user = await this.prisma.user.findUnique({ where: { id: auth.id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (!user.isActive) throw new AppException('FORBIDDEN', 'Faol bo‘lmagan akkaunt', 403);
    if (user.name !== name) {
      await this.prisma.user.update({ where: { id: user.id }, data: { name } });
      await this.audit.log({
        userId: user.id,
        action: 'user.updateMe',
        entity: 'user',
        entityId: user.id,
        oldValue: { name: user.name },
        newValue: { name },
      });
    }
    return this.me(auth);
  }

  // ---------------------------------------------------------------------------
  // Email: tasdiqlash, almashtirish, parol tiklash, xavfsizlik
  // ---------------------------------------------------------------------------

  private normalizeEmail(value: string): string {
    return (value ?? '').trim().toLowerCase();
  }

  private mailLocale(user: Pick<User, 'locale'>): 'uz' | 'en' {
    return (user.locale ?? '').toLowerCase().startsWith('en') ? 'en' : 'uz';
  }

  private webPath(locale: string, path: string): string {
    return `${this.mail.settings.webUrl}${locale === 'en' ? '/en' : ''}/${path}`;
  }

  private formatTime(locale: string, date = new Date()): string {
    try {
      return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'uz-UZ', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Asia/Tashkent',
      }).format(date);
    } catch {
      return date.toISOString();
    }
  }

  private isUniqueError(error: unknown): boolean {
    return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
  }

  /** Joriy yoki kutilayotgan manzilga tasdiqlash havolasini yuboradi. */
  private async sendVerificationEmail(
    user: User,
  ): Promise<{ sent: boolean; email?: string }> {
    const target = this.normalizeEmail(user.pendingEmail ?? user.email ?? '');
    if (!target) return { sent: false };
    if (!user.pendingEmail && user.emailVerifiedAt) return { sent: false };

    const type: EmailTokenType = user.pendingEmail ? 'change_email' : 'verify_email';
    const raw = await this.emailTokens.issue(user.id, type, target, EMAIL_VERIFY_TTL_MS);
    const locale = this.mailLocale(user);
    await this.mail.sendTransactional({
      userId: user.id,
      to: target,
      template: 'verify-email',
      locale,
      vars: {
        name: user.name,
        link: this.mail.tokenLink(locale, 'verify-email', raw),
        expiresHours: 24,
      },
    });
    return { sent: true, email: target };
  }

  private async sendPasswordChanged(user: User): Promise<void> {
    const target = this.normalizeEmail(user.email ?? '');
    if (!target || !user.emailVerifiedAt) return;
    const locale = this.mailLocale(user);
    await this.mail.sendTransactional({
      userId: user.id,
      to: target,
      template: 'password-changed',
      locale,
      vars: {
        name: user.name,
        time: this.formatTime(locale),
        link: this.webPath(locale, 'forgot-password'),
      },
    });
  }

  private async sendEmailChangedNotice(
    user: User,
    oldEmail: string,
    newEmail: string,
  ): Promise<void> {
    if (!oldEmail || this.normalizeEmail(oldEmail) === this.normalizeEmail(newEmail)) return;
    const locale = this.mailLocale(user);
    await this.mail.sendTransactional({
      userId: user.id,
      to: oldEmail,
      template: 'email-changed',
      locale,
      vars: {
        name: user.name,
        newEmail,
        time: this.formatTime(locale),
        link: this.webPath(locale, 'forgot-password'),
      },
    });
  }

  /** Profil/onboarding: email o'rnatish yoki almashtirish (joriy parol bilan). */
  async setEmail(auth: AuthUser, dto: SetEmailDto) {
    const email = this.normalizeEmail(dto.email);
    const user = await this.prisma.user.findUnique({ where: { id: auth.id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (!user.isActive) {
      throw new AppException('USER_DEACTIVATED', 'Akkaunt bloklangan', 403);
    }
    if (!(await bcrypt.compare(dto.password, user.passwordHash))) {
      throw new AppException('INVALID_CREDENTIALS', "Parol noto'g'ri", 401);
    }

    const current = this.normalizeEmail(user.email ?? '');
    if (Boolean(user.emailVerifiedAt) && current === email && !user.pendingEmail) {
      return { sent: false, email, alreadyVerified: true, pending: false };
    }
    if (!user.emailVerifiedAt && current === email && !user.pendingEmail) {
      const resent = await this.sendVerificationEmail(user);
      return { sent: resent.sent, email, alreadyVerified: false, pending: false };
    }

    await this.identity.assertEmailAvailable(email, user.id);
    const wasVerified = Boolean(user.emailVerifiedAt && user.email);

    try {
      if (wasVerified) {
        await this.prisma.user.update({
          where: { id: user.id },
          data: { pendingEmail: email },
        });
        const locale = this.mailLocale(user);
        await this.mail.sendTransactional({
          userId: user.id,
          to: user.email as string,
          template: 'email-change-requested',
          locale,
          vars: {
            name: user.name,
            newEmail: email,
            time: this.formatTime(locale),
            link: this.webPath(locale, 'forgot-password'),
          },
        });
        await this.sendVerificationEmail({ ...user, pendingEmail: email });
        return { sent: true, email, alreadyVerified: false, pending: true };
      }

      await this.prisma.user.update({
        where: { id: user.id },
        data: { email, emailVerifiedAt: null, pendingEmail: null, googleSubject: null },
      });
      await this.sendVerificationEmail({
        ...user,
        email,
        emailVerifiedAt: null,
        pendingEmail: null,
      });
      return { sent: true, email, alreadyVerified: false, pending: false };
    } catch (error) {
      if (this.isUniqueError(error)) {
        throw new AppException('EMAIL_TAKEN', 'Bu email manzil band', 409);
      }
      throw error;
    }
  }

  /** Onboarding: tasdiqlash havolasini qayta yuborish. */
  async resendEmailVerification(auth: AuthUser) {
    const user = await this.prisma.user.findUnique({ where: { id: auth.id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    const target = user.pendingEmail ?? user.email;
    if (!target || user.emailVerifiedAt && !user.pendingEmail) {
      throw new AppException(
        'EMAIL_ALREADY_VERIFIED',
        'Email allaqachon tasdiqlangan',
        400,
      );
    }
    const result = await this.sendVerificationEmail(user);
    return { sent: result.sent, email: result.email };
  }

  /** Ochiq endpoint: token bilan emailni tasdiqlash. */
  async verifyEmail(dto: VerifyEmailDto) {
    const token = await this.emailTokens.consume(dto.token, ['verify_email', 'change_email']);
    const target = this.normalizeEmail(token.email ?? '');
    if (!target) {
      throw new AppException('INVALID_EMAIL_TOKEN', "Havola noto'g'ri", 400);
    }
    const user = await this.loadUserSystem(token.userId);
    if (!user || !user.isActive) {
      throw new AppException('INVALID_EMAIL_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    return this.runForUser(user, async () => {
      await this.identity.assertEmailAvailable(target, user.id);

      const oldEmail = user.emailVerifiedAt ? user.email : null;
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: user.id },
            data: {
              email: target,
              emailVerifiedAt: new Date(),
              pendingEmail: null,
              ...(this.normalizeEmail(user.email ?? '') !== target ? { googleSubject: null } : {}),
            },
          });
          await tx.emailToken.updateMany({
            where: { userId: user.id, usedAt: null },
            data: { usedAt: new Date() },
          });
        });
      } catch (error) {
        if (this.isUniqueError(error)) {
          throw new AppException('EMAIL_TAKEN', 'Bu email manzil band', 409);
        }
        throw error;
      }

      if (oldEmail) {
        await this.sendEmailChangedNotice(user, oldEmail, target).catch(() => undefined);
      }
      return { verified: true, email: target };
    });
  }

  /**
   * Parolni unutdim. Har qanday holatda bir xil javob qaytadi — akkaunt
   * mavjudligini oshkor qilmaydi.
   */
  async forgotPassword(dto: ForgotPasswordDto) {
    // Exactly-one check stays outside the catch-all below so a malformed
    // request still gets a 400 (lookup/send failures stay silent).
    const identifier = this.resolveIdentifier(dto);
    try {
      // System-scoped (allowlisted) lookup+send; suspended centers fail
      // silently into the same {sent:true} response (no existence leak).
      await this.tenant.runAsSystem('auth-forgot-password-lookup', async () => {
      // Phase 3: identifier may be username or email (email = deprecated alias);
      // a reset mail is issued only when the account has a verified email.
      const user = identifier
        ? await this.prisma.user.findFirst({
            where: {
              ...(identifier.includes('@')
                ? { email: { equals: identifier, mode: 'insensitive' } }
                : { username: { equals: identifier, mode: 'insensitive' } }),
              emailVerifiedAt: { not: null },
              isActive: true,
            },
            include: { center: { select: { status: true } } },
          })
        : null;

      // Phase 1: email is nullable in the schema; the query matched a non-null
      // address, and the explicit guard keeps the send type-safe if that changes.
      if (user?.isActive && user.emailVerifiedAt && user.email && user.center?.status !== 'suspended') {
        const locale = this.mailLocale(user);
        const raw = await this.emailTokens.issue(
          user.id,
          'reset_password',
          null,
          PASSWORD_RESET_TTL_MS,
        );
        await this.mail.sendTransactional({
          userId: user.id,
          to: user.email,
          template: 'reset-password',
          locale,
          vars: {
            name: user.name,
            link: this.mail.tokenLink(locale, 'reset-password', raw),
            expiresMinutes: 30,
          },
        });
      }
      });
    } catch (error) {
      this.logger.warn(`Parol tiklash xati yuborilmadi: ${String(error)}`);
    }
    return { sent: true };
  }

  async resetPassword(dto: ResetPasswordDto) {
    const token = await this.emailTokens.consume(dto.token, ['reset_password']);
    const user = await this.loadUserSystem(token.userId);
    if (!user || !user.isActive) {
      throw new AppException('INVALID_EMAIL_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    const passwordHash = await bcrypt.hash(dto.password, 12);
    return this.runForUser(user, async () => {
      await this.prisma.$transaction([
        this.prisma.user.update({
          where: { id: user.id },
          data: { passwordHash, mustChangePassword: false },
        }),
        this.prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
      ]);
      await this.sendPasswordChanged(user).catch(() => undefined);
      return { reset: true };
    });
  }

  /** Login qilgan holatda parol almashtirish — barcha sessiyalar bekor qilinadi. */
  async changePassword(auth: AuthUser, dto: ChangePasswordDto) {
    return this.ownAccount(() => this.changePasswordInternal(auth, dto));
  }

  private async changePasswordInternal(auth: AuthUser, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({ where: { id: auth.id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);
    if (!(await bcrypt.compare(dto.currentPassword, user.passwordHash))) {
      throw new AppException('INVALID_CREDENTIALS', 'Joriy parol noto‘g‘ri', 401);
    }
    if (await bcrypt.compare(dto.newPassword, user.passwordHash)) {
      throw new AppException('SAME_PASSWORD', 'Yangi parol joriy paroldan farq qilsin', 400);
    }
    const passwordHash = await bcrypt.hash(dto.newPassword, 12);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: user.id },
        data: { passwordHash, mustChangePassword: false },
      }),
      this.prisma.refreshToken.deleteMany({ where: { userId: user.id } }),
    ]);
    await this.sendPasswordChanged(user).catch(() => undefined);
    return { changed: true };
  }

  async notificationPrefs(auth: AuthUser, dto: NotificationPrefsDto) {
    return this.ownAccount(() => this.notificationPrefsInternal(auth, dto));
  }

  private async notificationPrefsInternal(auth: AuthUser, dto: NotificationPrefsDto) {
    const user = await this.prisma.user.findUnique({ where: { id: auth.id } });
    if (!user) throw new AppException('USER_NOT_FOUND', 'Foydalanuvchi topilmadi', 404);

    const data: Prisma.UserUpdateInput = {};
    if (dto.securityAlerts !== undefined) data.emailSecurityAlerts = dto.securityAlerts;
    if (dto.newsOptIn !== undefined) {
      if (dto.newsOptIn && (!user.email || !user.emailVerifiedAt)) {
        throw new AppException(
          'EMAIL_REQUIRED',
          'Yangilik xatlariga obuna bo‘lish uchun emailni tasdiqlang',
          400,
        );
      }
      data.emailNewsOptIn = dto.newsOptIn;
      if (dto.newsOptIn) {
        data.newsOptInAt = new Date();
        data.newsOptOutAt = null;
        if (!user.newsUnsubscribeToken) {
          data.newsUnsubscribeToken = await this.uniqueUnsubscribeToken();
        }
      } else {
        data.newsOptOutAt = new Date();
      }
    }

    const updated = await this.prisma.user.update({ where: { id: user.id }, data });
    return {
      emailSecurityAlerts: updated.emailSecurityAlerts,
      emailNewsOptIn: updated.emailNewsOptIn,
    };
  }

  async loginEvents(auth: AuthUser) {
    const rows = await this.prisma.loginEvent.findMany({
      where: { userId: auth.id },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    return rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      device: describeDevice(row.userAgent),
      ip: maskIp(row.ip),
      country: row.country,
    }));
  }

  /** "Bu men emasman" — barcha refresh tokenlarni bekor qilish. */
  async revokeAllSessions(auth: AuthUser) {
    await this.prisma.refreshToken.deleteMany({ where: { userId: auth.id } });
    return { revoked: true };
  }

  private async uniqueUnsubscribeToken(): Promise<string> {
    for (let i = 0; i < 5; i++) {
      const token = randomBytes(24).toString('base64url');
      const exists = await this.prisma.user.findUnique({
        where: { newsUnsubscribeToken: token },
        select: { id: true },
      });
      if (!exists) return token;
    }
    throw new AppException('TOKEN_GENERATION_FAILED', 'Token yaratib bo‘lmadi', 500);
  }

  /**
   * Login tarixini yozadi va notanish qurilmadan birinchi kirishda ogohlantirish
   * yuboradi. Birinchi umriy login, ma'lum qurilma va 1 soatlik debounce — jim.
   */
  private async recordLogin(user: User, meta?: RequestMeta): Promise<void> {
    try {
      if (!meta) return;
      const pepper =
        this.config.get<string>('AUTH_IP_PEPPER') ||
        this.config.get<string>('JWT_SECRET') ||
        'proficio';
      const ipHash = hashIp(meta.ip, pepper);
      const deviceHash = hashDevice(meta.userAgent);
      const previous = await this.prisma.loginEvent.count({
        where: { userId: user.id },
      });
      await this.prisma.loginEvent.create({
        data: {
          userId: user.id,
          ipHash,
          ip: meta.ip,
          userAgent: meta.userAgent,
          deviceHash,
          country: meta.country,
        },
      });

      if (previous === 0) return;
      if (!user.email || !user.emailVerifiedAt || !user.emailSecurityAlerts) return;
      const sameDevice = await this.prisma.loginEvent.count({
        where: { userId: user.id, deviceHash },
      });
      if (sameDevice > 1) return;
      if (
        user.lastLoginAlertAt &&
        Date.now() - user.lastLoginAlertAt.getTime() < 60 * 60 * 1000
      ) {
        return;
      }

      await this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAlertAt: new Date() },
      });
      const locale = this.mailLocale(user);
      await this.mail.sendTransactional({
        userId: user.id,
        to: user.email,
        template: 'new-login',
        locale,
        vars: {
          name: user.name,
          time: this.formatTime(locale),
          device: describeDevice(meta.userAgent),
          ip: maskIp(meta.ip),
          link: this.webPath(locale, 'forgot-password'),
        },
      });
    } catch (error) {
      this.logger.warn(`Login tarixi/ogohlantirish xatosi (${user.id}): ${String(error)}`);
    }
  }

  private async issueTokens(user: User) {
    const accessToken = await this.jwt.signAsync({ sub: user.id, role: user.role });
    const refreshToken = randomBytes(48).toString('base64url');
    const rawDays = parseInt(this.config.get<string>('JWT_REFRESH_TTL_DAYS') ?? '30', 10);
    const days = Number.isFinite(rawDays) && rawDays > 0 ? rawDays : 30;
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(refreshToken),
        familyId: randomUUID(),
        expiresAt: new Date(Date.now() + days * 86_400_000),
      },
    });
    // Muddati o'tgan sessiyalarni tozalash
    await this.prisma.refreshToken.deleteMany({
      where: { userId: user.id, expiresAt: { lt: new Date() } },
    });
    return { accessToken, refreshToken };
  }

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }
}
