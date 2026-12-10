import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AppException } from '../common/app.exception';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

@ApiTags('mail')
@Controller('mail')
export class MailController {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Bir bosishli obunani bekor qilish. Email mijozlari `List-Unsubscribe`
   * orqali GET yoki POST yuborishi mumkin; ikkalasi ham qo'llab-quvvatlanadi.
   */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('unsubscribe')
  unsubscribeGet(@Query('token') token?: string) {
    return this.unsubscribe(token);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('unsubscribe')
  @HttpCode(200)
  unsubscribePost(
    @Query('token') queryToken?: string,
    @Body() body?: { token?: string },
  ) {
    return this.unsubscribe(queryToken ?? body?.token);
  }

  private async unsubscribe(rawToken?: string): Promise<{ unsubscribed: true }> {
    const token = (rawToken ?? '').trim();
    if (!token || token.length > 256) {
      throw new AppException('INVALID_UNSUBSCRIBE_TOKEN', "Havola noto'g'ri", 400);
    }
    const user = await this.prisma.user.findUnique({
      where: { newsUnsubscribeToken: token },
      select: { id: true, emailNewsOptIn: true },
    });
    if (!user) {
      throw new AppException('INVALID_UNSUBSCRIBE_TOKEN', "Havola noto'g'ri yoki eskirgan", 400);
    }
    if (user.emailNewsOptIn) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { emailNewsOptIn: false, newsOptOutAt: new Date() },
      });
    }
    return { unsubscribed: true };
  }
}
