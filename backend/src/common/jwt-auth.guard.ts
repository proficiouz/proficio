import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { TenantContext } from '../tenancy/tenant-context';
import { TenantService } from '../tenancy/tenant.service';
import { AppException } from './app.exception';
import {
  ALLOW_MUST_CHANGE_KEY,
  ALLOW_UNVERIFIED_KEY,
  IS_PUBLIC_KEY,
  OPTIONAL_AUTH_KEY,
} from './decorators';
import { AuthUser } from './types';

/**
 * Global JWT guard + tenant-context builder (Phase 2, prompt §6.4).
 *
 * The user row is reloaded from the DB on every request (role/block changes
 * apply immediately). The tenant context is derived ONLY from that DB row
 * (plus a validated X-Acting-Center header for super_admin):
 * - center user      -> center mode (suspended center -> 403)
 * - super_admin      -> platform mode, or center mode with
 *                       actorIsPlatform when acting on an existing center
 * - no/invalid token on @Public/@OptionalAuth routes -> anonymous
 * The JWT payload itself ({sub, role}) is never trusted for tenancy.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly logger = new Logger(JwtAuthGuard.name);

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    private readonly tenant: TenantService,
  ) {}

  /**
   * Stash the resolved context on the request (TenantContextInterceptor
   * wraps the handler in it) and best-effort enterWith for anything running
   * in the guard's own async chain (e.g. RolesGuard fallbacks).
   */
  private setContext(req: Request & { tenantContext?: TenantContext }, ctx: TenantContext): void {
    req.tenantContext = ctx;
    this.tenant.enter(ctx);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const isOptional = this.reflector.getAllAndOverride<boolean>(OPTIONAL_AUTH_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const allowUnverified = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const allowMustChange = this.reflector.getAllAndOverride<boolean>(ALLOW_MUST_CHANGE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();

    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;

    if (!token) {
      if (isPublic || isOptional) {
        this.setContext(req, { mode: 'anonymous' });
        return true;
      }
      throw new AppException('UNAUTHORIZED', 'Avval tizimga kiring', 401);
    }

    let user: {
      id: string;
      name: string;
      email: string | null;
      username: string;
      centerId: string | null;
      mustChangePassword: boolean;
      role: AuthUser['role'];
      isActive: boolean;
      emailVerifiedAt: Date | null;
      center: { id: string; status: string } | null;
      studentProfile: {
        userId: string;
        groupId: string | null;
        isApproved: boolean;
        currentPoints: number;
      } | null;
    } | null = null;
    let actingCenter: { id: string; status: string } | null = null;

    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        algorithms: ['HS256'],
      });
      // System scope (allowlisted): no tenant context exists yet on this request.
      const loaded = await this.tenant.runAsSystem('jwt-auth-user-load', async () => {
        const found = await this.prisma.user.findUnique({
          where: { id: payload.sub },
          select: {
            id: true,
            name: true,
            email: true,
            username: true,
            centerId: true,
            mustChangePassword: true,
            role: true,
            isActive: true,
            emailVerifiedAt: true,
            center: { select: { id: true, status: true } },
            studentProfile: {
              select: { userId: true, groupId: true, isApproved: true, currentPoints: true },
            },
          },
        });
        let acting: { id: string; status: string } | null = null;
        const actingHeader = req.headers['x-acting-center'];
        const actingId = Array.isArray(actingHeader) ? actingHeader[0] : actingHeader;
        if (found?.role === 'super_admin' && actingId) {
          acting = await this.prisma.center.findUnique({
            where: { id: actingId },
            select: { id: true, status: true },
          });
          if (!acting) {
            this.logger.warn(`X-Acting-Center ${actingId} ignored: center not found`);
          }
        } else if (actingId && found) {
          this.logger.warn(
            `X-Acting-Center ignored for non-super_admin user ${found.id} (role ${found.role})`,
          );
        }
        return { found, acting };
      });
      user = loaded.found;
      actingCenter = loaded.acting;
      if (!user || !user.isActive) throw new Error('inactive');
    } catch {
      if (isPublic || isOptional) {
        this.setContext(req, { mode: 'anonymous' });
        return true;
      }
      throw new AppException('UNAUTHORIZED', 'Token yaroqsiz yoki muddati tugagan', 401);
    }

    // Suspended center blocks its own users immediately (invariant I10):
    // login, refresh and every API call. Deliberate exception (A7): a
    // super_admin ACTING on a suspended center is allowed — platform support
    // must inspect/fix a suspended tenant. The acting banner shows the
    // suspended state so this is never silent.
    if (actingCenter?.status === 'suspended') {
      this.logger.warn(
        `super_admin ${user.id} acting on SUSPENDED center ${actingCenter.id} (support access, allowed)`,
      );
    }
    if (user.centerId && user.center?.status === 'suspended') {
      throw new AppException('CENTER_SUSPENDED', 'Bu markaz to\'xtatilgan', 403);
    }

    let ctx: TenantContext;
    let actingCenterId: string | null = null;
    if (user.centerId) {
      ctx = { mode: 'center', centerId: user.centerId, actorIsPlatform: false };
    } else if (actingCenter) {
      actingCenterId = actingCenter.id;
      ctx = { mode: 'center', centerId: actingCenter.id, actorIsPlatform: true };
    } else {
      ctx = { mode: 'platform' };
    }
    this.setContext(req, ctx);

    req.user = {
      id: user.id,
      name: user.name,
      // TEMP-PHASE2: AuthUser.email stays string until Phase 3 (see types.ts).
      email: user.email ?? '',
      role: user.role,
      username: user.username,
      centerId: user.centerId,
      mustChangePassword: user.mustChangePassword,
      isPlatform: user.role === 'super_admin',
      actingCenterId,
      studentProfile: user.studentProfile
        ? {
            userId: user.studentProfile.userId,
            groupId: user.studentProfile.groupId,
            isApproved: user.studentProfile.isApproved,
            currentPoints: user.studentProfile.currentPoints,
          }
        : null,
    };

    const requireVerified =
      (this.config.get<string>('AUTH_REQUIRE_VERIFIED_EMAIL') ?? '').trim().toLowerCase() ===
      'true';
    if (
      requireVerified &&
      !isPublic &&
      !isOptional &&
      !allowUnverified &&
      user.email != null &&
      user.emailVerifiedAt === null
    ) {
      throw new AppException(
        'EMAIL_VERIFICATION_REQUIRED',
        'Email manzilingizni tasdiqlang',
        403,
      );
    }

    if (user.mustChangePassword && !allowMustChange) {
      throw new AppException(
        'PASSWORD_CHANGE_REQUIRED',
        'Avval parolni almashtiring',
        403,
      );
    }

    return true;
  }
}
