import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser } from '../common/types';
import { CreateUserDto, QueryUsersDto, UpdateUserDto } from './dto/users.dto';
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

  /** Yangi foydalanuvchi qo'shish (admin rolini faqat super admin beradi) */
  @Post()
  @Roles('admin', 'super_admin')
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateUserDto) {
    return this.users.create(user, dto);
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
