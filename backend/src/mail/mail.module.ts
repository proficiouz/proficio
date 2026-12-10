import { Module } from '@nestjs/common';
import { EmailTokenService } from './email-token.service';
import { MailConfig } from './mail.config';
import { MailController } from './mail.controller';
import { MailOutboxService } from './mail-outbox.service';
import { MailService } from './mail.service';

@Module({
  controllers: [MailController],
  providers: [MailConfig, MailService, EmailTokenService, MailOutboxService],
  exports: [MailConfig, MailService, EmailTokenService, MailOutboxService],
})
export class MailModule {}
