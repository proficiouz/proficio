import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Role } from '@prisma/client';
import { TenantService } from '../tenancy/tenant.service';
import { AppException } from './app.exception';
import { ROLES_KEY } from './decorators';
import { AuthUser } from './types';

/** @Roles(...) dekoratori asosida rol tekshiruvi. Backend frontendga ishonmaydi. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tenant: TenantService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const req = context
      .switchToHttp()
      .getRequest<{ user?: AuthUser; tenantContext?: import('../tenancy/tenant-context').TenantContext }>();
    if (!req.user) throw new AppException('UNAUTHORIZED', 'Avval tizimga kiring', 401);
    if (roles.includes(req.user.role)) return true;
    // Acting mode (Phase 2 §6.7): a super_admin acting on a center counts as
    // that center's admin for center-scoped operations. The guard-stashed
    // request context is authoritative at this stage (ALS binding happens
    // in the interceptor, after guards).
    const ctx = req.tenantContext ?? this.tenant.current();
    if (
      req.user.role === 'super_admin' &&
      roles.includes('admin') &&
      ctx?.mode === 'center' &&
      ctx.actorIsPlatform
    ) {
      return true;
    }
    throw new AppException('FORBIDDEN', 'Bu amal uchun rolingiz yetarli emas', 403);
  }
}
