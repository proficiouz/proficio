import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser } from '../common/types';
import { Throttle } from '@nestjs/throttler';
import {
  BulkCreateUsersDto,
  CreateUserDto,
  LinkChildToParentDto,
  QueryUsersDto,
  UpdateUserDto,
} from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** Foydalanuvchilar ro'yxati (rol/guruh/email/qidiruv bo'yicha filter) */
  @Get()
  @Roles('admin', 'super_admin')
  list(@Query() q: QueryUsersDto) {
    return this.users.list(q);
  }

  /** Email qamrovi: jami / yo'q / tasdiqlanmagan / tasdiqlangan */
  @Get('email-coverage')
  @Roles('admin', 'super_admin')
  emailCoverage() {
    return this.users.emailCoverage();
  }

  /** Yangi foydalanuvchi qo'shish (teacher faqat o'z guruhi student/parent) */
  @Post()
  @Roles('teacher', 'admin', 'super_admin')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUserDto) {
    return this.users.create(user, dto);
  }

  /** Ommaviy import (dry-run validatsiya + all-or-nothing commit) */
  @Post('bulk')
  @Roles('teacher', 'admin', 'super_admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  bulkCreate(@CurrentUser() user: AuthUser, @Body() dto: BulkCreateUsersDto) {
    return this.users.bulkCreate(user, dto);
  }

  /** Bitta foydalanuvchi — o'zi, admin, bog'langan ota-ona yoki guruh o'qituvchisi ko'ra oladi */
  @Get(':id')
  getOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.getOne(user, id);
  }

  /** Profilni tahrirlash (isApproved, guruh, rol, parol, email va h.k.) */
  @Patch(':id')
  @Roles('admin', 'super_admin')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.users.update(user, id, dto);
  }

  /** Tasdiqlash havolasini qayta yuborish. */
  @Post(':id/send-verification')
  @Roles('admin', 'super_admin')
  sendVerification(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.sendVerificationToUser(user, id);
  }

  /** Staff parol tiklash — vaqtinchalik parol bir marta qaytariladi */
  @Post(':id/reset-password')
  @Roles('teacher', 'admin', 'super_admin')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  resetPassword(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.resetPassword(user, id);
  }

  /** Ota-onaga studentni bog'lash (staff tomoni) */
  @Post(':parentId/children')
  @Roles('teacher', 'admin', 'super_admin')
  linkChild(
    @CurrentUser() user: AuthUser,
    @Param('parentId') parentId: string,
    @Body() dto: LinkChildToParentDto,
  ) {
    return this.users.linkChildToParent(user, parentId, dto.studentId);
  }

  /** Ota-onadan studentni uzish (staff tomoni) */
  @Delete(':parentId/children/:studentId')
  @Roles('teacher', 'admin', 'super_admin')
  unlinkChild(
    @CurrentUser() user: AuthUser,
    @Param('parentId') parentId: string,
    @Param('studentId') studentId: string,
  ) {
    return this.users.unlinkChildFromParent(user, parentId, studentId);
  }

  /**
   * Emailni qo'lda tasdiqlangan deb belgilash — center admin (acting super ham).
   * Faqat tasdiqlash xati yetib bormagan foydalanuvchi uchun
   * (manzil egasi shaxsan tekshirilgach). Har harakat auditga yoziladi.
   */
  @Post(':id/verify-email')
  @Roles('admin', 'super_admin')
  verifyEmail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.manualVerifyEmail(user, id);
  }

  /** Foydalanuvchini deaktivatsiya qilish (yumshoq o'chirish) — center admin */
  @Delete(':id')
  @Roles('admin', 'super_admin')
  deactivate(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.users.deactivate(user, id);
  }
}
