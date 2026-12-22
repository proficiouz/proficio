import { Body, Controller, Get, HttpCode, Patch, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import {
  AllowMustChangePassword,
  AllowUnverifiedEmail,
  CurrentUser,
  Public,
  Roles,
} from '../common/decorators';
import { getRequestMeta } from '../common/request-meta';
import { AuthUser } from '../common/types';
import { AuthService } from './auth.service';
import {
  ChangePasswordDto,
  DesktopAuthorizeDto,
  DesktopExchangeDto,
  ForgotPasswordDto,
  GoogleLoginDto,
  LinkChildDto,
  LoginDto,
  LogoutDto,
  NotificationPrefsDto,
  RefreshDto,
  ResetPasswordDto,
  SetEmailDto,
  UpdateMeDto,
  VerifyEmailDto,
} from './dto/auth.dto';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /**
   * Tizimga kirish.
   * Limit IP bo'yicha hisoblanadi — markazda hamma bitta Wi-Fi'dan kirishi mumkin,
   * shuning uchun 30/daqiqa (ro'yxatdan o'tish esa 10/daqiqa).
   */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('login')
  @HttpCode(200)
  login(@Body() dto: LoginDto, @Req() req: Request) {
    return this.auth.login(dto, getRequestMeta(req));
  }

  @Public()
  @Get('google/config')
  googleConfig() {
    return this.auth.googleConfig();
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('google')
  @HttpCode(200)
  googleLogin(@Body() dto: GoogleLoginDto, @Req() req: Request) {
    return this.auth.googleLogin(dto, getRequestMeta(req));
  }

  /** Access tokenni yangilash */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body() dto: RefreshDto) {
    return this.auth.refresh(dto);
  }

  /** Parolni unutdim — email orqali. Javob doim bir xil. */
  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('forgot-password')
  @HttpCode(200)
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.auth.forgotPassword(dto);
  }

  /** Token bilan yangi parol o'rnatish. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @Post('reset-password')
  @HttpCode(200)
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.auth.resetPassword(dto);
  }

  /** Email tasdiqlash havolasidagi tokenni iste'mol qilish. */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  @Post('email/verify')
  @HttpCode(200)
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.auth.verifyEmail(dto);
  }

  /** Ota-ona farzandini bog'lash kodi orqali ulaydi */
  @Roles('parent')
  @ApiBearerAuth()
  @Post('link-child')
  @HttpCode(200)
  linkChild(@CurrentUser() user: AuthUser, @Body() dto: LinkChildDto) {
    return this.auth.linkChild(user, dto);
  }

  /** Joriy foydalanuvchi profili */
  @ApiBearerAuth()
  @AllowUnverifiedEmail()
  @AllowMustChangePassword()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user);
  }

  /** O'z ismini tahrirlash — barcha rollar (login qilingan) */
  @ApiBearerAuth()
  @Patch('me')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateMeDto) {
    return this.auth.updateMe(user, dto);
  }

  /** Email o'rnatish yoki almashtirish — joriy parol talab qilinadi. */
  @ApiBearerAuth()
  @AllowUnverifiedEmail()
  @Patch('me/email')
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  setEmail(@CurrentUser() user: AuthUser, @Body() dto: SetEmailDto) {
    return this.auth.setEmail(user, dto);
  }

  /** Tasdiqlash havolasini qayta yuborish (onboarding). */
  @ApiBearerAuth()
  @AllowUnverifiedEmail()
  @Post('email/resend')
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 3_600_000 } })
  resendEmail(@CurrentUser() user: AuthUser) {
    return this.auth.resendEmailVerification(user);
  }

  /** Parolni almashtirish — barcha sessiyalar bekor qilinadi. */
  @ApiBearerAuth()
  @AllowMustChangePassword()
  @Patch('me/password')
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(user, dto);
  }

  /** Xavfsizlik xatlari va yangiliklar obunasi. */
  @ApiBearerAuth()
  @Patch('me/notifications')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  notificationPrefs(@CurrentUser() user: AuthUser, @Body() dto: NotificationPrefsDto) {
    return this.auth.notificationPrefs(user, dto);
  }

  /** Oxirgi loginlar (o'z ma'lumotlari). */
  @ApiBearerAuth()
  @Get('login-events')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  loginEvents(@CurrentUser() user: AuthUser) {
    return this.auth.loginEvents(user);
  }

  /** Barcha sessiyalarni bekor qilish. */
  @ApiBearerAuth()
  @Post('sessions/revoke-all')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  revokeAll(@CurrentUser() user: AuthUser) {
    return this.auth.revokeAllSessions(user);
  }

  /** Chiqish — refresh tokenni bekor qilish */
  @ApiBearerAuth()
  @AllowUnverifiedEmail()
  @AllowMustChangePassword()
  @Post('logout')
  @HttpCode(200)
  logout(@CurrentUser() user: AuthUser, @Body() dto: LogoutDto) {
    return this.auth.logout(user.id, dto.refreshToken);
  }

  /**
   * Desktop (Tauri) uchun bir martalik kirish kodi.
   * Web sahifa (`/oauth/desktop`) o'quvchi sessiyasi bilan chaqiradi.
   */
  @Roles('student')
  @ApiBearerAuth()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post('desktop/authorize')
  @HttpCode(200)
  authorizeDesktop(@CurrentUser() user: AuthUser, @Body() dto: DesktopAuthorizeDto) {
    return this.auth.authorizeDesktop(user, dto);
  }

  /**
   * Desktop kirish kodini sessiya tokenlariga almashtirish (PKCE-S256).
   * Kod bir martalik, 5 daqiqa yashaydi, qurilmaga bog'langan.
   */
  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('desktop/exchange')
  @HttpCode(200)
  exchangeDesktopCode(@Body() dto: DesktopExchangeDto) {
    return this.auth.exchangeDesktopCode(dto);
  }
}
