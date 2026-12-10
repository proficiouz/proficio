import { describe, expect, it } from 'vitest';
import {
  MailTemplateName,
  escapeHtml,
  renderMail,
  sanitizeSubject,
} from './mail.templates';

describe('mail templates', () => {
  it('renders the Uzbek verification mail with the token link', () => {
    const mail = renderMail('verify-email', 'uz', {
      name: 'Ali',
      link: 'https://proficio.trqsh.uz/uz/verify-email#token=abc',
      expiresHours: 24,
    });
    expect(mail.subject).toContain('email manzilingizni tasdiqlang');
    expect(mail.html).toContain('https://proficio.trqsh.uz/uz/verify-email#token=abc');
    expect(mail.text).toContain('24 soat');
    expect(mail.html).toContain('Ali');
  });

  it('renders English reset mail with the 30 minute expiry', () => {
    const mail = renderMail('reset-password', 'en', {
      name: 'Ali',
      link: 'https://proficio.trqsh.uz/en/reset-password#token=abc',
      expiresMinutes: 30,
    });
    expect(mail.subject).toContain('reset your password');
    expect(mail.text).toContain('30 minutes');
  });

  it('escapes HTML in user-controlled values', () => {
    const mail = renderMail('verify-email', 'uz', {
      name: '<script>alert(1)</script>',
      link: 'https://example.com/verify#token=a&b',
      expiresHours: 24,
    });
    expect(mail.html).not.toContain('<script>alert(1)</script>');
    expect(mail.html).toContain('&lt;script&gt;');
    expect(mail.html).toContain('token=a&amp;b');
  });

  it('strips CR/LF from subjects to prevent header injection', () => {
    expect(sanitizeSubject('Hello\r\nBcc: evil@example.com')).toBe(
      'Hello Bcc: evil@example.com',
    );
  });

  it('includes the unsubscribe link in news mail', () => {
    const mail = renderMail('news', 'uz', {
      name: 'Ali',
      title: 'Yangi kurs',
      excerpt: 'IELTS kursi boshlandi',
      articleUrl: 'https://proficio.trqsh.uz/uz/news/a1',
      unsubscribeUrl: 'https://proficio.trqsh.uz/uz/news/unsubscribe?token=t1',
    });
    expect(mail.subject).toContain('Yangi kurs');
    expect(mail.html).toContain('news/unsubscribe?token=t1');
    expect(mail.html).toContain('IELTS kursi boshlandi');
  });

  it('escapes ampersands in the escapeHtml helper', () => {
    expect(escapeHtml('a & b < c')).toBe('a &amp; b &lt; c');
  });

  it('marks every template as send-only and advertises no reply address', () => {
    const templates: MailTemplateName[] = [
      'verify-email',
      'reset-password',
      'password-changed',
      'new-login',
      'email-change-requested',
      'email-changed',
      'news',
    ];
    const vars = {
      name: 'Ali',
      link: 'https://proficio.trqsh.uz/en/verify-email#token=abc',
      expiresHours: 24,
      expiresMinutes: 30,
      time: '2026-12-10 12:00',
      device: 'Chrome / Windows',
      ip: '203.0.113.1',
      newEmail: 'ali@example.com',
      title: 'News',
      excerpt: 'Excerpt',
      articleUrl: 'https://proficio.trqsh.uz/en/news/a1',
      unsubscribeUrl: 'https://proficio.trqsh.uz/en/news/unsubscribe?token=t1',
    };

    for (const template of templates) {
      const en = renderMail(template, 'en', vars);
      expect(en.text).toContain('Please do not reply');
      expect(en.html).toContain('Please do not reply');
      expect(en.text).not.toMatch(/@trqsh\.uz/);

      const uz = renderMail(template, 'uz', vars);
      expect(uz.text).toContain('javob bermang');
      expect(uz.html).toContain('javob bermang');
      expect(uz.text).not.toMatch(/@trqsh\.uz/);
    }
  });
});
