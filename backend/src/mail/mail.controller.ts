import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../common/decorators';
import { MailOutboxService } from './mail-outbox.service';

@ApiTags('mail')
@Controller('mail')
export class MailController {
  constructor(private readonly outbox: MailOutboxService) {}

  /**
   * Bir bosishli obunani bekor qilish. Email mijozlari `List-Unsubscribe`
   * orqali GET yoki POST yuborishi mumkin; ikkalasi ham qo'llab-quvvatlanadi.
   */
  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Get('unsubscribe')
  unsubscribeGet(@Query('token') token?: string) {
    return this.outbox.unsubscribe(token);
  }

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Post('unsubscribe')
  @HttpCode(200)
  unsubscribePost(
    @Query('token') queryToken?: string,
    @Body() body?: { token?: string },
  ) {
    return this.outbox.unsubscribe(queryToken ?? body?.token);
  }
}
