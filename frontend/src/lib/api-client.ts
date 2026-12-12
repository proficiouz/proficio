import { getPathname } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type { ApiResponse, PageMeta } from "./types";

/** Backend qaytargan xatolik — `code` bo'yicha UI qaror qabul qiladi */
export class ApiError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Brauzerdan API chaqirish. Har doim Next proxy orqali —
 * token cookie'da qoladi, JS uni ko'rmaydi (`/api/backend/[...path]`).
 */
const BASE = "/api/backend";

/**
 * Email tasdiqlanmagan foydalanuvchi himoyalangan endpointga urilganda backend
 * `403 EMAIL_VERIFICATION_REQUIRED` qaytaradi. Uni onboarding sahifasiga
 * yo'naltiramiz — aks holda har bir sahifa "xatolik" bo'lib ko'rinadi.
 */
/** Locale-aware path via next-intl navigation helper (as-needed prefix). */
function localizedPath(href: string): string {
  if (typeof window === "undefined") return href;
  const first = window.location.pathname.split("/")[1];
  const locale = routing.locales.includes(first as (typeof routing.locales)[number])
    ? (first as (typeof routing.locales)[number])
    : routing.defaultLocale;
  return getPathname({ href, locale });
}

function redirectToCompleteEmail() {
  if (typeof window === "undefined") return;
  const target = localizedPath("/complete-email");
  if (window.location.pathname !== target) window.location.assign(target);
}

function redirectToChangePassword() {
  if (typeof window === "undefined") return;
  const target = localizedPath("/change-password");
  if (window.location.pathname !== target) window.location.assign(target);
}

function isEmailGateError(status: number, code: string): boolean {
  return status === 403 && code === "EMAIL_VERIFICATION_REQUIRED";
}

function isMustChangePasswordError(status: number, code: string): boolean {
  return status === 403 && code === "PASSWORD_CHANGE_REQUIRED";
}

interface RequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Query parametrlari — undefined/null qiymatlar tashlab yuboriladi */
  query?: Record<string, string | number | boolean | undefined | null>;
}

function buildQuery(query?: RequestOptions["query"]): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const s = params.toString();
  return s ? `?${s}` : "";
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { body, query, headers, ...rest } = options;
  const isFormData = body instanceof FormData;

  const res = await fetch(`${BASE}${path}${buildQuery(query)}`, {
    ...rest,
    headers: {
      ...(isFormData ? {} : body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });

  // Uploadlar (audio/rasm) katta bo'lganda oraliq server JSON emas, oddiy
  // xatolik qaytarishi mumkin — res.json() crash bo'lmasligi uchun.
  let json: ApiResponse<T>;
  try {
    json = (await res.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(
      res.status === 413 ? "FILE_TOO_LARGE" : "UPSTREAM",
      res.statusText ? `${res.statusText} (${res.status})` : `Server error (${res.status})`,
      res.status,
    );
  }

  if (!res.ok || !json.success) {
    const error = "error" in json ? json.error : undefined;
    const code = error?.code ?? "UNKNOWN";
    if (isEmailGateError(res.status, code)) redirectToCompleteEmail();
    if (isMustChangePasswordError(res.status, code)) redirectToChangePassword();
    throw new ApiError(
      code,
      error?.message ?? "Kutilmagan xatolik yuz berdi",
      res.status,
    );
  }

  return json.data;
}

/** Pagination bilan keladigan ro'yxatlar uchun — `meta` ham kerak bo'lganda */
async function requestPaged<T>(
  path: string,
  options: RequestOptions = {},
): Promise<{ data: T; meta?: PageMeta }> {
  const { body, query, headers, ...rest } = options;
  const res = await fetch(`${BASE}${path}${buildQuery(query)}`, {
    ...rest,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  const json = (await res.json()) as ApiResponse<T>;
  if (!res.ok || !json.success) {
    const error = "error" in json ? json.error : undefined;
    const code = error?.code ?? "UNKNOWN";
    if (isEmailGateError(res.status, code)) redirectToCompleteEmail();
    if (isMustChangePasswordError(res.status, code)) redirectToChangePassword();
    throw new ApiError(
      code,
      error?.message ?? "Kutilmagan xatolik yuz berdi",
      res.status,
    );
  }
  return { data: json.data, meta: json.meta };
}

export const api = {
  get: <T>(path: string, query?: RequestOptions["query"]) =>
    request<T>(path, { method: "GET", query }),

  getPaged: <T>(path: string, query?: RequestOptions["query"]) =>
    requestPaged<T>(path, { method: "GET", query }),

  post: <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),

  put: <T>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),

  patch: <T>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),

  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

/** Auth route'lari proxy orqali emas, alohida handler'lar orqali ketadi */
export const authApi = {
  async login(identifier: string, password: string) {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ identifier, password }),
    });
    const json = (await res.json()) as ApiResponse<{ user: import("./types").PublicUser }>;
    if (!res.ok || !json.success) {
      const error = "error" in json ? json.error : undefined;
      throw new ApiError(error?.code ?? "UNKNOWN", error?.message ?? "Kirishda xatolik", res.status);
    }
    return json.data.user;
  },

  async logout() {
    await fetch("/api/auth/logout", { method: "POST" });
  },
};
