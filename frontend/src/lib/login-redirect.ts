import { routing } from "@/i18n/routing";

const LOCAL_ORIGIN = "https://proficio.invalid";

export function safeLoginNext(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(next)) {
    return null;
  }
  try {
    const url = new URL(next, LOCAL_ORIGIN);
    return url.origin === LOCAL_ORIGIN && !url.pathname.startsWith("//") ? next : null;
  } catch {
    return null;
  }
}

export function loginPath(locale: string, path: string): string {
  return locale === "en" ? `/en${path}` : path;
}

export function loginDestination(locale: string, next?: string | null): string {
  return safeLoginNext(next) ?? loginPath(locale, "/dashboard");
}

export function loginLocale(locale?: string | null) {
  return locale === "en" ? "en" : routing.defaultLocale;
}
