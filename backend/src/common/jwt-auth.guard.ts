import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { Request } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AppException } from './app.exception';
import {
  ALLOW_UNVERIFIED_KEY,
  IS_PUBLIC_KEY,
  OPTIONAL_AUTH_KEY,
} from './decorators';
import { AuthUser } from './types';

/**
 * Global JWT guard. Har bir so'rovda tokenni tekshiradi va foydalanuvchini
 * bazadan yuklaydi — shunda rol o'zgarishi yoki bloklash darhol kuchga kiradi.
 *
 * `AUTH_REQUIRE_VERIFIED_EMAIL=true` bo'lsa, email tasdiqlanmagan faol
 * foydalanuvchi faqat onboarding endpointlariga kira oladi (403).
 * Tekshiruv `try/catch` dan tashqarida — aks holda 403 401 ga aylanib ketardi.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
  ) {}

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
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();

    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;

    if (!token) {
      if (isPublic || isOptional) return true;
      throw new AppException('UNAUTHORIZED', 'Avval tizimga kiring', 401);
    }

    let user: {
      id: string;
      name: string;
      // Phase 1: email nullable in schema (Phase 3 identity); DTOs still require it.
      email: string | null;
      role: AuthUser['role'];
      isActive: boolean;
      emailVerifiedAt: Date | null;
      studentProfile: {
        userId: string;
        groupId: string | null;
        isApproved: boolean;
        currentPoints: number;
      } | null;
    } | null = null;

    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, {
        algorithms: ['HS256'],
      });
      user = await this.prisma.user.findUnique({
        where: { id: payload.sub },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          isActive: true,
          emailVerifiedAt: true,
          studentProfile: {
            select: { userId: true, groupId: true, isApproved: true, currentPoints: true },
          },
        },
      });
      if (!user || !user.isActive) throw new Error('inactive');
    } catch {
      if (isPublic || isOptional) return true;
      throw new AppException('UNAUTHORIZED', 'Token yaroqsiz yoki muddati tugagan', 401);
    }

    req.user = {
      id: user.id,
      name: user.name,
      // TEMP-PHASE1: AuthUser.email is still string until Phase 3 widens it;
      // Phase 1 creation flows always set an email, so '' is unreachable in practice.
      email: user.email ?? '',
      role: user.role,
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
      user.emailVerifiedAt === null
    ) {
      throw new AppException(
        'EMAIL_VERIFICATION_REQUIRED',
        'Email manzilingizni tasdiqlang',
        403,
      );
    }

    return true;
  }
}
