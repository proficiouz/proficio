import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import { Role } from '@prisma/client';
import { AuthUser } from './types';

export const IS_PUBLIC_KEY = 'isPublic';
/** Autentifikatsiyasiz ochiq endpoint */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const OPTIONAL_AUTH_KEY = 'optionalAuth';
/** Token bo'lsa foydalanuvchi aniqlanadi, bo'lmasa ham kirish mumkin (mehmon rejimi) */
export const OptionalAuth = () => SetMetadata(OPTIONAL_AUTH_KEY, true);

export const ALLOW_UNVERIFIED_KEY = 'allowUnverifiedEmail';
/**
 * `AUTH_REQUIRE_VERIFIED_EMAIL=true` bo'lganda ham email tasdiqlanmagan
 * foydalanuvchiga ruxsat beriladigan endpoint (onboarding).
 */
export const AllowUnverifiedEmail = () => SetMetadata(ALLOW_UNVERIFIED_KEY, true);

export const ALLOW_MUST_CHANGE_KEY = 'allowMustChangePassword';
/**
 * Route may be called while `mustChangePassword` is set (Phase 2 §6.4):
 * GET /auth/me, PATCH /auth/me/password, POST /auth/logout only.
 */
export const AllowMustChangePassword = () => SetMetadata(ALLOW_MUST_CHANGE_KEY, true);

export const ROLES_KEY = 'roles';
/** Endpointga kirishga ruxsat berilgan rollar */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);

/** Joriy autentifikatsiyalangan foydalanuvchi */
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUser | undefined => {
    const req = ctx.switchToHttp().getRequest<{ user?: AuthUser }>();
    return req.user;
  },
);
