/**
 * Markaz brendi — bir joyda. Nomni yoki aloqa ma'lumotlarini o'zgartirish
 * uchun faqat shu faylni tahrirlang.
 */
export const CENTER = {
  name: "PROFICIO",
  shortName: "PROFICIO",
  tagline: "Ingliz tili va xalqaro imtihonlarga tayyorlov markazi",
  slogan: "Learn. Prove. Advance.",
  founder: "Aziz Akhtamov",
  phone: "+998 90 123 45 67",
  phone2: "+998 91 234 56 78",
  address: "Shofirkon tumani, Buxoro viloyati",
  coords: { lat: 40.12277447703201, lng: 64.48947270925045 },
  mapZoom: 15,
  mapUrl: "https://maps.app.goo.gl/LgHbm8EYxr7FHBCdA",
  // Email manzili tayyor bo'lgach shu yerga yozing — footerda avtomatik ko'rinadi.
  email: "",
  telegram: "https://t.me/proficio_uz",
  telegramHandle: "@proficio_uz",
  instagram: "https://instagram.com/proficio",
} as const;

/**
 * Backend manzili. Faqat SERVER tomonda ishlatiladi:
 * brauzer hech qachon backendga to'g'ridan-to'g'ri murojaat qilmaydi,
 * hamma so'rov Next.js proxy (/api/backend/...) orqali o'tadi —
 * shunda access token httpOnly cookie'da qolib, JS'ga ko'rinmaydi.
 */
export const API_URL = process.env.API_URL ?? "http://localhost:3001/v1";

/**
 * Public web URL shown to users (printed login cards, "copy link", etc.).
 * Comes from env only: NEXT_PUBLIC_WEB_URL. Interim default is the LIVE
 * host until CUTOVER (docs/DOMAIN_CUTOVER.md); the proficio.uz target is
 * set via env at cutover — never hardcode it in UI/content.
 */
export const WEB_URL = (
  process.env.NEXT_PUBLIC_WEB_URL ?? "https://proficio.trqsh.uz"
).replace(/\/+$/, "");

/** Cookie nomlari */
export const COOKIE = {
  access: "pf_at",
  refresh: "pf_rt",
  role: "pf_role",
  /** Phase 4 (§8.2): super_admin acting-mode center id (httpOnly; the
   *  backend proxy turns it into the X-Acting-Center header). */
  acting: "pf_ac",
} as const;
