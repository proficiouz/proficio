import { describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { MailConfig } from './mail.config';

function config(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('MailConfig', () => {
  it('is send-only by default: no Reply-To header', () => {
    const mail = new MailConfig(config({ NODE_ENV: 'test', MAIL_DRIVER: 'console' }));
    expect(mail.settings.replyTo).toBeNull();
  });

  it('accepts a valid optional Reply-To', () => {
    const mail = new MailConfig(
      config({
        NODE_ENV: 'test',
        MAIL_DRIVER: 'console',
        MAIL_REPLY_TO: 'support@example.com',
      }),
    );
    expect(mail.settings.replyTo).toBe('support@example.com');
  });

  it('rejects an invalid Reply-To when one is set', () => {
    expect(
      () =>
        new MailConfig(
          config({
            NODE_ENV: 'test',
            MAIL_DRIVER: 'console',
            MAIL_REPLY_TO: 'not-an-email',
          }),
        ),
    ).toThrow(/MAIL_REPLY_TO/);
  });

  it('requires a configuration set for the SES driver', () => {
    expect(
      () =>
        new MailConfig(
          config({
            NODE_ENV: 'production',
            MAIL_DRIVER: 'ses',
            AWS_ACCESS_KEY_ID: 'key',
            AWS_SECRET_ACCESS_KEY: 'secret',
          }),
        ),
    ).toThrow(/SES_CONFIGURATION_SET/);
  });
});
