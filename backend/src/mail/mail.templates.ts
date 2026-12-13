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
    brand: 'Proficio',
    tagline: "Ingliz tili va xalqaro imtihonlarga tayyorlov markazi",
    greeting: (name: string) => `Assalomu alaykum, ${name}!`,
    verifySubject: 'Proficio — email manzilingizni tasdiqlang',
    verifyTitle: 'Email manzilingizni tasdiqlang',
    verifyBody: (hours: string) =>
      `Proficio hisobingizni faollashtirish uchun quyidagi tugmani bosing. Havola ${hours} soat amal qiladi.`,
    verifyButton: 'Emailni tasdiqlash',
    resetSubject: 'Proficio — parolni tiklash',
    resetTitle: 'Parolni tiklash',
    resetBody: (minutes: string) =>
      `Parolingizni tiklash uchun quyidagi tugmani bosing. Havola ${minutes} daqiqa amal qiladi.`,
    resetButton: "Yangi parol o‘rnatish",
    passwordSubject: "Proficio — parolingiz o‘zgartirildi",
    passwordTitle: "Parolingiz o‘zgartirildi",
    passwordBody: (time: string) =>
      `Hisobingiz paroli ${time} da o‘zgartirildi. Agar bu siz bo‘lmasangiz, darhol parolni tiklang.`,
    passwordButton: 'Parolni tiklash',
    loginSubject: 'Proficio — yangi qurilmadan kirish',
    loginTitle: 'Yangi qurilmadan kirish',
    loginBody: (time: string, device: string, ip: string) =>
      `Hisobingizga yangi qurilmadan kirildi.\nVaqt: ${time}\nQurilma: ${device}\nIP manzil: ${ip}`,
    loginButton: "Bu men emasman — parolni tiklash",
    changedSubject: "Proficio — email manzilingiz o‘zgartirildi",
    changedTitle: "Email manzilingiz o‘zgartirildi",
    changedBody: (newEmail: string, time: string) =>
      `Hisobingizning email manzili ${newEmail} ga o‘zgartirildi (${time}). Agar bu siz bo‘lmasangiz, darhol parolni tiklang.`,
    changedButton: "Bu men emasman — parolni tiklash",
    changeRequestSubject: "Proficio — email o‘zgartirish so‘rovi",
    changeRequestTitle: "Email o‘zgartirish so‘rovi",
    changeRequestBody: (newEmail: string, time: string) =>
      `Hisobingiz uchun email manzilni ${newEmail} ga o‘zgartirish so‘raldi (${time}). Tasdiqlash uchun yangi manzilga yuborilgan havolani bosing. Agar bu siz bo‘lmasangiz, darhol parolni tiklang va yangi manzilni tasdiqlamang.`,
    newsSubject: (title: string) => `Proficio — yangi maqola: ${title}`,
    newsTitle: 'Yangi maqola',
    newsButton: "Maqolani o‘qish",
    unsubscribe: "Yangilik xatlarini olishni to‘xtatish",
    unsubscribeHint:
      "Yangilik xatlari faqat siz rozilik berganingiz uchun yuboriladi. Bir bosishda bekor qilishingiz mumkin.",
    ignore:
      "Agar siz bu amalni so‘ramagan bo‘lsangiz, xatni e'tiborsiz qoldiring — hisobingiz paroli o‘zgarmaydi.",
    fallback: 'Tugma ishlamasa, quyidagi havolani brauzerga nusxalang:',
    footer: 'Bu xat avtomatik yuborildi.',
    contact: 'Iltimos, bu xatga javob bermang.',
  },
  en: {
    brand: 'Proficio',
    tagline: 'English language and international exam preparation center',
    greeting: (name: string) => `Hello, ${name}!`,
    verifySubject: 'Proficio — verify your email address',
    verifyTitle: 'Verify your email address',
    verifyBody: (hours: string) =>
      `Click the button below to finish setting up your Proficio account. The link is valid for ${hours} hours.`,
    verifyButton: 'Verify email',
    resetSubject: 'Proficio — reset your password',
    resetTitle: 'Reset your password',
    resetBody: (minutes: string) =>
      `Click the button below to reset your password. The link is valid for ${minutes} minutes.`,
    resetButton: 'Set a new password',
    passwordSubject: 'Proficio — your password was changed',
    passwordTitle: 'Your password was changed',
    passwordBody: (time: string) =>
      `Your account password was changed on ${time}. If this was not you, reset your password immediately.`,
    passwordButton: 'Reset password',
    loginSubject: 'Proficio — new sign-in',
    loginTitle: 'New sign-in to your account',
    loginBody: (time: string, device: string, ip: string) =>
      `Your account was signed in from a new device.\nTime: ${time}\nDevice: ${device}\nIP address: ${ip}`,
    loginButton: 'This was not me — reset password',
    changedSubject: 'Proficio — your email address was changed',
    changedTitle: 'Your email address was changed',
    changedBody: (newEmail: string, time: string) =>
      `Your account email was changed to ${newEmail} on ${time}. If this was not you, reset your password immediately.`,
    changedButton: 'This was not me — reset password',
    changeRequestSubject: 'Proficio — email change requested',
    changeRequestTitle: 'Email change requested',
    changeRequestBody: (newEmail: string, time: string) =>
      `A request was made to change your account email to ${newEmail} on ${time}. Open the link sent to the new address to confirm. If this was not you, reset your password immediately and do not confirm the new address.`,
    newsSubject: (title: string) => `Proficio — new article: ${title}`,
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
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:28px 0;"><tr><td bgcolor="#ffe44d" style="border:2px solid #0a1030;border-radius:28px;text-align:center;mso-padding-alt:16px 26px;"><a href="${escapeHtml(url)}" style="display:inline-block;padding:16px 26px;color:#0a1030;font-size:15px;line-height:20px;font-weight:700;text-decoration:none;border-radius:28px;mso-padding-alt:0;">${escapeHtml(label)}&nbsp; &#8599;</a></td></tr></table>`;
}

function paragraph(text: string): string {
  return `<p style="margin:0 0 18px;font-size:16px;line-height:1.75;color:#2c3464;">${escapeHtml(text).replace(/\n/g, '<br>')}</p>`;
}

function linkFallback(url: string, label: string): string {
  return `<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:#64748b;">${escapeHtml(label)}</p><p style="margin:0 0 24px;font-size:13px;line-height:1.5;word-break:break-all;"><a href="${escapeHtml(url)}" style="color:#2438c8;">${escapeHtml(url)}</a></p>`;
}

function details(rows: [string, string][]): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0;border:1px solid #d5daea;border-radius:16px;background:#e9edff;">${rows.map(([label, value]) => `<tr><td width="30%" valign="top" style="padding:12px 16px;font-size:12px;line-height:20px;color:#46508c;">${escapeHtml(label)}</td><td valign="top" style="padding:12px 16px;font-size:13px;line-height:20px;font-weight:600;color:#0a1030;word-break:break-word;">${escapeHtml(value)}</td></tr>`).join('')}</table>`;
}

interface LayoutInput {
  locale: MailLocale;
  title: string;
  preheader: string;
  bodyHtml: string;
  footerHtml?: string;
  kind?: 'account' | 'security' | 'news';
  /** Phase 4 (§8.6): recipient's center name shown under the platform brand. */
  centerName?: string;
}

function layout(input: LayoutInput): string {
  const c = COPY[input.locale];
  const labels = input.locale === 'uz'
    ? { account: 'Hisobingiz uchun', security: 'Hisob xavfsizligi', news: 'Proficio kundaligi', slogan: 'O‘rgan. Isbotla. Yuksal.', center: 'Markaz' }
    : { account: 'Your Proficio account', security: 'Account security', news: 'The Proficio journal', slogan: 'Learn. Prove. Advance.', center: 'Center' };
  return `<!doctype html>
<html lang="${input.locale}" xmlns="http://www.w3.org/1999/xhtml">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${escapeHtml(input.title)}</title>
<style>body,table,td,a{-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%}table{border-collapse:separate;mso-table-lspace:0pt;mso-table-rspace:0pt}a{overflow-wrap:anywhere}@media only screen and (max-width:620px){.mail-outer{padding:20px 10px!important}.mail-pad{padding-left:24px!important;padding-right:24px!important}.mail-title{font-size:28px!important}.mail-header{padding-top:28px!important;padding-bottom:28px!important}}</style></head>
<body style="margin:0;padding:0;width:100%;background:#eef0f7;font-family:Arial,Helvetica,sans-serif;color:#0a1030;">
<div aria-hidden="true" style="display:none!important;max-height:0;max-width:0;overflow:hidden;opacity:0;mso-hide:all;">${escapeHtml(input.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef0f7" class="mail-outer" style="padding:40px 16px;">
<tr><td align="center">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#faf9f6;border:1px solid #d5daea;border-radius:24px;overflow:hidden;">
<tr><td bgcolor="#6b8aff" class="mail-pad mail-header" style="padding:36px 40px;border-radius:23px 23px 0 0;border-bottom:2px solid #0a1030;">
<div style="font-size:32px;line-height:38px;font-weight:800;letter-spacing:-1.5px;color:#0a1030;">${c.brand}<span style="color:#ffe44d;">.</span></div>
<p style="margin:8px 0 0;font-size:12px;line-height:19px;color:#17234d;">${escapeHtml(c.tagline)}</p>
${input.centerName ? `<p style="margin:2px 0 0;font-size:12px;line-height:19px;color:#17234d;">${escapeHtml(labels.center)}: <b>${escapeHtml(input.centerName)}</b></p>` : ''}
</td></tr>
<tr><td class="mail-pad" style="padding:36px 40px 12px;">
<p style="margin:0 0 18px;font-size:11px;line-height:18px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;color:#46508c;">${escapeHtml(labels[input.kind ?? 'account'])}</p>
<h1 class="mail-title" style="margin:0 0 26px;font-size:34px;line-height:1.15;letter-spacing:-1px;font-weight:800;color:#0a1030;">${escapeHtml(input.title)}</h1>
${input.bodyHtml}
</td></tr>
<tr><td class="mail-pad" style="padding:0 40px 32px;">
${input.footerHtml ?? ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="border-top:1px solid #d5daea;padding-top:24px;">
<p style="margin:0 0 8px;font-size:13px;line-height:20px;font-weight:700;color:#0a1030;">${escapeHtml(labels.slogan)}</p>
<p style="margin:0;font-size:12px;line-height:19px;color:#596380;">${escapeHtml(c.footer)} ${escapeHtml(c.contact)}</p>
</td></tr></table>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
<p style="margin:18px 0 0;font-size:11px;line-height:18px;color:#596380;">Proficio &middot; ${escapeHtml(c.tagline)}</p>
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
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.verifyBody(hours))}${button(link, c.verifyButton)}${linkFallback(link, c.fallback)}${paragraph(c.ignore)}`;
  return {
    subject: sanitizeSubject(c.verifySubject),
    html: layout({ locale, title: c.verifyTitle, preheader: c.verifyBody(hours), bodyHtml: body, centerName: v(vars, 'centerName') || undefined }),
    text: `${c.greeting(name)}\n\n${c.verifyBody(hours)}\n\n${link}\n\n${c.ignore}\n\n${c.footer} ${c.contact}`,
  };
}

function renderReset(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const link = v(vars, 'link');
  const minutes = v(vars, 'expiresMinutes') || '30';
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.resetBody(minutes))}${button(link, c.resetButton)}${linkFallback(link, c.fallback)}${paragraph(c.ignore)}`;
  return {
    subject: sanitizeSubject(c.resetSubject),
    html: layout({ locale, title: c.resetTitle, preheader: c.resetBody(minutes), bodyHtml: body, centerName: v(vars, 'centerName') || undefined }),
    text: `${c.greeting(name)}\n\n${c.resetBody(minutes)}\n\n${link}\n\n${c.ignore}\n\n${c.footer} ${c.contact}`,
  };
}

function renderPasswordChanged(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const time = v(vars, 'time');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.passwordBody(time))}${button(link, c.passwordButton)}${linkFallback(link, c.fallback)}`;
  return {
    subject: sanitizeSubject(c.passwordSubject),
    html: layout({ kind: 'security', locale, title: c.passwordTitle, preheader: c.passwordBody(time), bodyHtml: body, centerName: v(vars, 'centerName') || undefined }),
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
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p>${paragraph(locale === 'uz' ? 'Hisobingizga yangi qurilmadan kirildi. Ma’lumotlarni tekshiring. Agar bu siz bo‘lmasangiz, parolingizni darhol tiklang.' : 'We noticed a sign-in from a new device. Review the details below. If this was not you, reset your password immediately.')}${details([[locale === 'uz' ? 'Vaqt' : 'Time', time], [locale === 'uz' ? 'Qurilma' : 'Device', device], [locale === 'uz' ? 'IP manzil' : 'IP address', ip]])}${button(link, c.loginButton)}${linkFallback(link, c.fallback)}`;
  return {
    subject: sanitizeSubject(c.loginSubject),
    html: layout({ kind: 'security', locale, title: c.loginTitle, preheader: c.loginBody(time, device, ip), bodyHtml: body, centerName: v(vars, 'centerName') || undefined }),
    text: `${c.greeting(name)}\n\n${c.loginBody(time, device, ip)}\n\n${link}\n\n${c.contact}`,
  };
}

function renderEmailChanged(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const newEmail = v(vars, 'newEmail');
  const time = v(vars, 'time');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.changedBody(newEmail, time))}${button(link, c.changedButton)}${linkFallback(link, c.fallback)}`;
  return {
    subject: sanitizeSubject(c.changedSubject),
    html: layout({ kind: 'security', locale, title: c.changedTitle, preheader: c.changedBody(newEmail, time), bodyHtml: body, centerName: v(vars, 'centerName') || undefined }),
    text: `${c.greeting(name)}\n\n${c.changedBody(newEmail, time)}\n\n${link}\n\n${c.contact}`,
  };
}

function renderEmailChangeRequested(locale: MailLocale, vars: MailVars): RenderedMail {
  const c = COPY[locale];
  const name = v(vars, 'name') || (locale === 'uz' ? "foydalanuvchi" : 'there');
  const newEmail = v(vars, 'newEmail');
  const time = v(vars, 'time');
  const link = v(vars, 'link');
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p>${paragraph(c.changeRequestBody(newEmail, time))}${button(link, c.changedButton)}${linkFallback(link, c.fallback)}`;
  return {
    subject: sanitizeSubject(c.changeRequestSubject),
    html: layout({
      kind: 'security',
      locale,
      title: c.changeRequestTitle,
      preheader: c.changeRequestBody(newEmail, time),
      bodyHtml: body,
      centerName: v(vars, 'centerName') || undefined,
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
  const body = `<p style="margin:0 0 16px;font-size:16px;line-height:1.65;color:#2c3464;">${escapeHtml(c.greeting(name))}</p><h2 style="margin:0 0 12px;font-size:19px;line-height:1.35;color:#0a1030;">${escapeHtml(title)}</h2>${paragraph(excerpt)}${button(articleUrl, c.newsButton)}${paragraph(c.unsubscribeHint)}`;
  const unsubscribeHtml = unsubscribeUrl
    ? `<p style="margin:0;font-size:12px;line-height:1.5;color:#94a3b8;"><a href="${escapeHtml(unsubscribeUrl)}" style="color:#64748b;text-decoration:underline;">${escapeHtml(c.unsubscribe)}</a></p>`
    : '';
  return {
    subject,
    html: layout({
      locale,
      kind: 'news',
      title: c.newsTitle,
      preheader: title,
      bodyHtml: body,
      footerHtml: unsubscribeHtml,
      centerName: v(vars, 'centerName') || undefined,
    }),
    text: `${c.greeting(name)}\n\n${title}\n\n${excerpt}\n\n${articleUrl}\n\n${unsubscribeUrl ? `${c.unsubscribe}: ${unsubscribeUrl}\n\n` : ''}${c.contact}`,
  };
}

function renderContent(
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

export function renderMail(template: MailTemplateName, locale: MailLocale, vars: MailVars): RenderedMail {
  const rendered = renderContent(template, locale, vars);
  return { ...rendered, text: `Proficio\n\n${rendered.text}` };
}
