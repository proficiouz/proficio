/**
 * Email shablonlari — uz/en. Har bir qiymat HTML-escape qilinadi, sarlavhadan
 * CR/LF olib tashlanadi (header injection oldini olish uchun).
 */

export type MailLocale = 'uz' | 'en';

export type MailTemplateName =
  | 'verify-email'
  | 'reset-password'
  | 'password-changed'
  | 'new-login'
  | 'email-change-requested'
  | 'email-changed'
  | 'news';

export interface RenderedMail {
  subject: string;
  html: string;
  text: string;
}

export type MailVars = Record<string, string | number | undefined | null>;

export function normalizeMailLocale(raw: string | null | undefined): MailLocale {
  return (raw ?? '').trim().toLowerCase().startsWith('en') ? 'en' : 'uz';
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeSubject(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

function v(vars: MailVars, key: string): string {
  return String(vars[key] ?? '');
}

function e(vars: MailVars, key: string): string {
  return escapeHtml(v(vars, key));
}

const COPY = {
  uz: {
    brand: 'PROFICIO',
    tagline: "Ingliz tili va xalqaro imtihonlarga tayyorlov markazi",
    greeting: (name: string) => `Assalomu alaykum, ${name}!`,
    verifySubject: 'PROFICIO — email manzilingizni tasdiqlang',
    verifyTitle: 'Email manzilingizni tasdiqlang',
    verifyBody: (hours: string) =>
      `PROFICIO akkauntingizni yakunlash uchun quyidagi tugmani bosing. Havola ${hours} soat amal qiladi.`,
    verifyButton: 'Emailni tasdiqlash',
    resetSubject: 'PROFICIO — parolni tiklash',
    resetTitle: 'Parolni tiklash',
    resetBody: (minutes: string) =>
      `Parolingizni tiklash uchun quyidagi tugmani bosing. Havola ${minutes} daqiqa amal qiladi.`,
    resetButton: "Yangi parol o'rnatish",
    passwordSubject: "PROFICIO — parolingiz o'zgartirildi",
    passwordTitle: "Parolingiz o'zgartirildi",
    passwordBody: (time: string) =>
      `Akkauntingiz paroli ${time} da o'zgartirildi. Agar bu siz bo'lmasangiz, darhol parolni tiklang.`,
    passwordButton: 'Parolni tiklash',
    loginSubject: 'PROFICIO — yangi qurilmadan kirish',
    loginTitle: 'Yangi qurilmadan kirish',
    loginBody: (time: string, device: string, ip: string) =>
      `Akkauntingizga yangi qurilmadan kirildi.\nVaqt: ${time}\nQurilma: ${device}\nIP manzil: ${ip}`,
    loginButton: "Bu men emasman — parolni tiklash",
    changedSubject: "PROFICIO — email manzilingiz o'zgartirildi",
    changedTitle: "Email manzilingiz o'zgartirildi",
    changedBody: (newEmail: string, time: string) =>
      `Akkauntingizning email manzili ${newEmail} ga o'zgartirildi (${time}). Agar bu siz bo'lmasangiz, darhol parolni tiklang.`,
    changedButton: "Bu men emasman — parolni tiklash",
    changeRequestSubject: "PROFICIO — email o'zgartirish so'rovi",
    changeRequestTitle: "Email o'zgartirish so'rovi",
    changeRequestBody: (newEmail: string, time: string) =>
      `Akkauntingiz uchun email manzilni ${newEmail} ga o'zgartirish so'raldi (${time}). Tasdiqlash uchun yangi manzilga yuborilgan havolani bosing. Agar bu siz bo'lmasangiz, darhol parolni tiklang va yangi manzilni tasdiqlamang.`,
    newsSubject: (title: string) => `PROFICIO — yangi maqola: ${title}`,
    newsTitle: 'Yangi maqola',
    newsButton: "Maqolani o'qish",
    unsubscribe: "Yangilik xatlarini olishni to'xtatish",
    unsubscribeHint:
      "Yangilik xatlari faqat siz rozilik berganingiz uchun yuboriladi. Bir bosishda bekor qilishingiz mumkin.",
    ignore:
      "Agar siz bu amalni so'ramagan bo'lsangiz, xatni e'tiborsiz qoldiring — akkauntingiz xavfsiz.",
    fallback: 'Tugma ishlamasa, quyidagi havolani brauzerga nusxalang:',
    footer: 'Bu xat avtomatik yuborildi.',
    contact: 'Iltimos, bu xatga javob bermang.',
  },
  en: {
    brand: 'PROFICIO',
    tagline: 'English language and international exam preparation center',
    greeting: (name: string) => `Hello, ${name}!`,
    verifySubject: 'PROFICIO — verify your email address',
    verifyTitle: 'Verify your email address',
    verifyBody: (hours: string) =>
      `Click the button below to finish setting up your PROFICIO account. The link is valid for ${hours} hours.`,
    verifyButton: 'Verify email',
    resetSubject: 'PROFICIO — reset your password',
    resetTitle: 'Reset your password',
    resetBody: (minutes: string) =>
      `Click the button below to reset your password. The link is valid for ${minutes} minutes.`,
    resetButton: 'Set a new password',
    passwordSubject: 'PROFICIO — your password was changed',
    passwordTitle: 'Your password was changed',
    passwordBody: (time: string) =>
      `Your account password was changed on ${time}. If this was not you, reset your password immediately.`,
    passwordButton: 'Reset password',
    loginSubject: 'PROFICIO — new sign-in',
    loginTitle: 'New sign-in to your account',
    loginBody: (time: string, device: string, ip: string) =>
      `Your account was signed in from a new device.\nTime: ${time}\nDevice: ${device}\nIP address: ${ip}`,
    loginButton: 'This was not me — reset password',
    changedSubject: 'PROFICIO — your email address was changed',
    changedTitle: 'Your email address was changed',
    changedBody: (newEmail: string, time: string) =>
      `Your account email was changed to ${newEmail} on ${time}. If this was not you, reset your password immediately.`,
    changedButton: 'This was not me — reset password',
    changeRequestSubject: 'PROFICIO — email change requested',
    changeRequestTitle: 'Email change requested',
    changeRequestBody: (newEmail: string, time: string) =>
      `A request was made to change your account email to ${newEmail} on ${time}. Open the link sent to the new address to confirm. If this was not you, reset your password immediately and do not confirm the new address.`,
    newsSubject: (title: string) => `PROFICIO — new article: ${title}`,
    newsTitle: 'New article',
    newsButton: 'Read the article',
    unsubscribe: 'Unsubscribe from news emails',
    unsubscribeHint:
      'News emails are sent only because you opted in. You can unsubscribe with one click.',
    ignore: 'If you did not request this, you can safely ignore this email.',
    fallback: "If the button does not work, copy this link into your browser:",
    footer: 'This message was sent automatically.',
    contact: 'Please do not reply to this email.',
  },
} as const;

function button(url: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0;"><tr><td style="border-radius:10px;background:#0f766e;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 26px;color:#ffffff;font-size:16px;font-weight:600;text-decoration:none;border-radius:10px;">${escapeHtml(label)}</a></td></tr></table>`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;white-space:pre-line;">${escapeHtml(text)}</p>`;
}

function linkFallback(url: string, label: string): string {
  return `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(label)}</p><p style="margin:0 0 24px;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${escapeHtml(url)}" style="color:#0f766e;">${escapeHtml(url)}</a></p>`;
}

interface LayoutInput {
  locale: MailLocale;
  title: string;
  preheader: string;
  bodyHtml: string;
  footerHtml?: string;
}

function layout(input: LayoutInput): string {
  const c = COPY[input.locale];
  return `<!doctype html>
<html lang="${input.locale}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(input.title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
<tr><td style="padding:28px 32px 8px;">
<div style="font-size:22px;font-weight:800;letter-spacing:0.5px;color:#0f172a;">PROFICIO</div>
<div style="font-size:12px;color:#64748b;margin-top:4px;">${escapeHtml(c.tagline)}</div>
</td></tr>
<tr><td style="padding:16px 32px 8px;">
<h1 style="margin:0 0 20px;font-size:22px;line-height:1.3;color:#0f172a;">${escapeHtml(input.title)}</h1>
${input.bodyHtml}
</td></tr>
<tr><td style="padding:0 32px 28px;">
${input.footerHtml ?? ''}
<hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0 16px;">
<p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#94a3b8;">${escapeHtml(c.footer)} ${escapeHtml(c.contact)}</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

function renderVerify(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const link = v(vars, 'link');
  const hours = v(vars, 'expiresHours') || '24';
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.verifyBody(hours))}${button(link, c.verifyButton)}${linkFallback(link, c.fallback)}${paragraph(c.ignore)}`;
  return {
    subject: sanitizeSubject(c.verifySubject),
    html: layout({ locale, title: c.verifyTitle, preheader: c.verifyBody(hours), bodyHtml: body }),
    text: `${c.greeting(name)}\n\n${c.verifyBody(hours)}\n\n${link}\n\n${c.ignore}\n\n${c.footer} ${c.contact}`,
  };
}

function renderReset(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const link = v(vars, 'link');
  const minutes = v(vars, 'expiresMinutes') || '30';
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.resetBody(minutes))}${button(link, c.resetButton)}${linkFallback(link, c.fallback)}${paragraph(c.ignore)}`;
  return {
    subject: sanitizeSubject(c.resetSubject),
    html: layout({ locale, title: c.resetTitle, preheader: c.resetBody(minutes), bodyHtml: body }),
    text: `${c.greeting(name)}\n\n${c.resetBody(minutes)}\n\n${link}\n\n${c.ignore}\n\n${c.footer} ${c.contact}`,
  };
}

function renderPasswordChanged(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const time = v(vars, 'time');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.passwordBody(time))}${button(link, c.passwordButton)}`;
  return {
    subject: sanitizeSubject(c.passwordSubject),
    html: layout({ locale, title: c.passwordTitle, preheader: c.passwordBody(time), bodyHtml: body }),
    text: `${c.greeting(name)}\n\n${c.passwordBody(time)}\n\n${link}\n\n${c.contact}`,
  };
}

function renderNewLogin(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const time = v(vars, 'time');
  const device = v(vars, 'device');
  const ip = v(vars, 'ip');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.loginBody(time, device, ip))}${button(link, c.loginButton)}`;
  return {
    subject: sanitizeSubject(c.loginSubject),
    html: layout({ locale, title: c.loginTitle, preheader: c.loginBody(time, device, ip), bodyHtml: body }),
    text: `${c.greeting(name)}\n\n${c.loginBody(time, device, ip)}\n\n${link}\n\n${c.contact}`,
  };
}

function renderEmailChanged(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const newEmail = v(vars, 'newEmail');
  const time = v(vars, 'time');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.changedBody(newEmail, time))}${button(link, c.changedButton)}`;
  return {
    subject: sanitizeSubject(c.changedSubject),
    html: layout({ locale, title: c.changedTitle, preheader: c.changedBody(newEmail, time), bodyHtml: body }),
    text: `${c.greeting(name)}\n\n${c.changedBody(newEmail, time)}\n\n${link}\n\n${c.contact}`,
  };
}

function renderEmailChangeRequested(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const newEmail = v(vars, 'newEmail');
  const time = v(vars, 'time');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.changeRequestBody(newEmail, time))}${button(link, c.changedButton)}`;
  return {
    subject: sanitizeSubject(c.changeRequestSubject),
    html: layout({
      locale,
      title: c.changeRequestTitle,
      preheader: c.changeRequestBody(newEmail, time),
      bodyHtml: body,
    }),
    text: `${c.greeting(name)}\n\n${c.changeRequestBody(newEmail, time)}\n\n${link}\n\n${c.contact}`,
  };
}

function renderNews(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const title = v(vars, 'title');
  const excerpt = v(vars, 'excerpt');
  const articleUrl = v(vars, 'articleUrl');
  const unsubscribeUrl = v(vars, 'unsubscribeUrl');
  const subject = sanitizeSubject(c.newsSubject(title));
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#334155;">${escapeHtml(c.greeting(name))}</p><h2 style="margin:0 0 12px;font-size:19px;line-height:1.35;color:#0f172a;">${escapeHtml(title)}</h2>${paragraph(excerpt)}${button(articleUrl, c.newsButton)}${paragraph(c.unsubscribeHint)}`;
  const unsubscribeHtml = unsubscribeUrl
    ? `<p style="margin:0;font-size:12px;line-height:1.5;color:#94a3b8;"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748b;text-decoration:underline;">${escapeHtml(c.unsubscribe)}</a></p>`
    : '';
  return {
    subject,
    html: layout({
      locale,
      title: c.newsTitle,
      preheader: title,
      bodyHtml: body,
      footerHtml: unsubscribeHtml,
    }),
    text: `${c.greeting(name)}\n\n${title}\n\n${excerpt}\n\n${articleUrl}\n\n${unsubscribeUrl ? `${c.unsubscribe}: ${unsubscribeUrl}\n\n` : ''}${c.contact}`,
  };
}

export function renderMail(
  template: MailTemplateName,
  locale: MailLocale,
  vars: MailVars,
): RenderedMail {
  switch (template) {
    case 'verify-email':
      return renderVerify(locale, vars);
    case 'reset-password':
      return renderReset(locale, vars);
    case 'password-changed':
      return renderPasswordChanged(locale, vars);
    case 'new-login':
      return renderNewLogin(locale, vars);
    case 'email-change-requested':
      return renderEmailChangeRequested(locale, vars);
    case 'email-changed':
      return renderEmailChanged(locale, vars);
    case 'news':
      return renderNews(locale, vars);
  }
}
