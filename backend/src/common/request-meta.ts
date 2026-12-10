import { createHash } from 'crypto';
import { Request } from 'express';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
  country: string | null;
}

/**
 * Ishonchli proxy sarlavhalaridan mijoz ma'lumotini oladi. Cloudflare
 * `cf-connecting-ip` ustun, keyin `x-forwarded-for` birinchi qiymati.
 */
export function getRequestMeta(req: Request): RequestMeta {
  const forwarded = firstHeader(req.headers['x-forwarded-for']);
  const cloudflareIp = firstHeader(req.headers['cf-connecting-ip']);
  const ip = (cloudflareIp ?? forwarded ?? req.ip ?? req.socket?.remoteAddress ?? '')
    .replace(/^::ffff:/, '')
    .slice(0, 64) || null;
  const userAgent = firstHeader(req.headers['user-agent'])?.slice(0, 400) ?? null;
  const country = firstHeader(req.headers['cf-ipcountry'])?.slice(0, 8).toUpperCase() ?? null;
  return { ip, userAgent, country };
}

function firstHeader(value: string | string[] | undefined): string | null {
  if (!value) return null;
  const first = Array.isArray(value) ? value[0] : value.split(',')[0];
  const trimmed = first?.trim();
  return trimmed ? trimmed : null;
}

export function hashIp(ip: string | null, pepper: string): string {
  return createHash('sha256').update(`${pepper}:${ip ?? ''}`).digest('hex');
}

export function hashDevice(userAgent: string | null): string {
  const normalized = (userAgent ?? 'unknown').trim().toLowerCase().slice(0, 400);
  return createHash('sha256').update(normalized).digest('hex');
}

/** Emailda ko'rsatish uchun qisqa, o'qiladigan qurilma nomi. */
export function describeDevice(userAgent: string | null): string {
  const ua = (userAgent ?? '').toLowerCase();
  if (!ua) return "Noma'lum qurilma";
  let browser = "Brauzer";
  if (ua.includes('edg/')) browser = 'Microsoft Edge';
  else if (ua.includes('chrome/') && !ua.includes('chromium')) browser = 'Google Chrome';
  else if (ua.includes('firefox/')) browser = 'Mozilla Firefox';
  else if (ua.includes('safari/') && !ua.includes('chrome')) browser = 'Safari';
  else if (ua.includes('telegram')) browser = 'Telegram';
  else if (ua.includes('okhttp')) browser = 'Ilova';
  else if (ua.includes('curl')) browser = 'curl';

  let os = '';
  if (ua.includes('android')) os = 'Android';
  else if (ua.includes('iphone')) os = 'iPhone';
  else if (ua.includes('ipad')) os = 'iPad';
  else if (ua.includes('windows')) os = 'Windows';
  else if (ua.includes('mac os x') || ua.includes('macintosh')) os = 'macOS';
  else if (ua.includes('linux')) os = 'Linux';

  return os ? `${browser} · ${os}` : browser;
}

/** API javobida to'liq IP ko'rsatilmaydi. */
export function maskIp(ip: string | null): string {
  if (!ip) return '—';
  if (ip.includes(':')) {
    const parts = ip.split(':').filter(Boolean);
    return parts.length >= 3 ? `${parts.slice(0, 3).join(':')}:…` : 'IPv6';
  }
  const parts = ip.split('.');
  if (parts.length === 4) return `${parts[0]}.${parts[1]}.${parts[2]}.x`;
  return '—';
}
