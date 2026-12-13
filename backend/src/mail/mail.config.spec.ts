import { describe, expect, it } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { MailConfig } from './mail.config';

function config(values: Record<string, string | undefined>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

describe('MailConfig', () => {
  it.each([
    undefined,
    'PROFICIO <no-reply@proficio.trqsh.uz>',
    'Proficio <notify@example.com>',
    'notify@example.com',
  ])('uses the Proficio sender name and preserves the configured address: %s', (from) => {
    const mail = new MailConfig(config({ NODE_ENV: 'test', MAIL_FROM: from }));
    // Domain correction (2026-12-13): unset MAIL_FROM defaults to the interim
    // SES-verified trqsh sender (proficio.uz is the CUTOVER target, not live);
    // an explicitly configured address is preserved as-is.
    const expectedAddress = !from
      ? 'no-reply@proficio.trqsh.uz'
      : from.includes('example.com')
        ? 'notify@example.com'
        : 'no-reply@proficio.trqsh.uz';
    expect(mail.settings.from).toBe(`Proficio <${expectedAddress}>`);
  });

  it('defaults prod web/public URLs to the interim trqsh hosts (pre-CUTOVER)', () => {
    const mail = new MailConfig(config({ NODE_ENV: 'production' }));
    expect(mail.settings.webUrl).toBe('https://proficio.trqsh.uz');
    expect(mail.settings.publicUrl).toBe('https://apiproficio.trqsh.uz');
  });

  it('rejects header injection in a sender display name', () => {
    expect(() => new MailConfig(config({ MAIL_FROM: 'Proficio\r\nBcc: other@example.com <notify@example.com>' }))).toThrow(/MAIL_FROM/);
  });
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
