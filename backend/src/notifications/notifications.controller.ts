import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service';
import { CurrentUser, Roles } from '../common/decorators';
import { AuthUser } from '../common/types';
import { BroadcastDto } from './dto/broadcast.dto';
import { QueryNotificationsDto } from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /** Joriy foydalanuvchining bildirishnomalari (eng yangilari birinchi) */
  @Get()
  async list(@CurrentUser() user: AuthUser, @Query() q: QueryNotificationsDto) {
    return this.notifications.list(user, q);
  }

  /**
   * Ommaviy e'lon yuborish (in-app + Telegram).
   * audience: all | role | group | debtors
   */
  @Roles('admin', 'super_admin')
  @Post('broadcast')
  @HttpCode(200)
  async broadcast(@CurrentUser() user: AuthUser, @Body() dto: BroadcastDto) {
    const result = await this.notifications.broadcast(dto);
    await this.audit.log({
      userId: user.id,
      action: 'notification.broadcast',
      entity: 'notification',
      newValue: {
        audience: dto.audience,
        role: dto.role,
        groupId: dto.groupId,
        notified: result.notified,
        text: dto.text.slice(0, 200),
      },
    });
    return result;
  }

  // Diqqat: 'read-all' marshruti ':id/read' bilan to'qnashmaydi, lekin tartib saqlanadi
  /** Barcha bildirishnomalarni "o'qilgan" deb belgilash (qo'ng'iroq belgisi uchun) */
  @Patch('read-all')
  async markAllRead(@CurrentUser() user: AuthUser) {
    return this.notifications.markAllRead(user);
  }

  /** Bildirishnomani "o'qilgan" deb belgilash */
  @Patch(':id/read')
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.notifications.markRead(user, id);
  }
}
