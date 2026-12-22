import type { Locale } from "@/i18n/routing";

/**
 * Legal documents (Privacy / Terms / Cookies) in uz (primary) + en.
 * Rendered by components/legal/legal-page.tsx; ids are URL anchors.
 */
export type LegalDocId = "privacy" | "terms" | "cookies";

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
  list?: string[];
}

export interface LegalDoc {
  title: string;
  updatedAt: string;
  intro: string;
  sections: LegalSection[];
}

const UPDATED = { uz: "13-dekabr, 2026", en: "December 13, 2026" } as const;

const UZ: Record<LegalDocId, LegalDoc> = {
  privacy: {
    title: "Maxfiylik siyosati",
    updatedAt: UPDATED.uz,
    intro:
      "Ushbu Maxfiylik siyosati Proficio platformasi — veb-sayt, o'quv markazlari uchun boshqaruv paneli va desktop ilova — qanday shaxsiy ma'lumotlarni yig'ishini, qanday maqsadlarda ishlatishini va qanday himoya qilishini tushuntiradi. Platformadan foydalanish orqali siz ushbu siyosatga rozilik bildirasiz.",
    sections: [
      {
        id: "general",
        heading: "Umumiy qoidalar",
        paragraphs: [
          "Proficio — o'quv markazlari uchun ko'p markazli boshqaruv platformasi. Har bir o'quv markazi o'z o'qituvchilari, o'quvchilari va ota-onalarining ma'lumotlari bo'yicha operator hisoblanadi; Proficio ushbu ma'lumotlarni markaz nomidan qayta ishlovchi sifatida boshqaradi.",
          "Markazlar o'rtasida ma'lumotlar qat'iy ajratilgan: bir markazning foydalanuvchisi boshqa markazning ma'lumotlariga kira olmaydi. Platforma kutubxonasi (umumiy testlar, videolar va maqolalar) bundan mustasno — u barcha markazlarga ochiq.",
        ],
      },
      {
        id: "data-collected",
        heading: "Qanday ma'lumotlar yig'iladi",
        paragraphs: [
          "Biz faqat xizmat ko'rsatish uchun zarur bo'lgan ma'lumotlarni yig'amiz:",
        ],
        list: [
          "Hisob ma'lumotlari: ism, login (username), ixtiyoriy email manzili;",
          "Google orqali kirish tanlanganda: Google akkauntining noyob identifikatori va tasdiqlangan email manzili;",
          "O'quv ma'lumotlari: guruh, davomat, to'lovlar tarixi, ballar va mukofotlar tarixi;",
          "Test natijalari: javoblar, baholar va speaking bo'limlarida yozib olingan ovozli javoblar;",
          "Ota-ona va farzand bog'liqliklari (ota-ona farzandining yutuqlarini kuzatishi uchun);",
          "Texnik ma'lumotlar: kirish tarixi, qurilma va brauzer turi, IP manzilning himoyalangan xeshi;",
          "Sozlamalar: xabarnoma tanlovlari, til, ixtiyoriy ravishda Telegram akkaunti bog'lash.",
        ],
      },
      {
        id: "purpose",
        heading: "Ma'lumotlardan foydalanish maqsadlari",
        paragraphs: [
          "Ma'lumotlar quyidagi maqsadlarda ishlatiladi: hisob yaratish va kirishni ta'minlash; davomat, to'lovlar va ballarni yuritish; test va mock imtihonlarni yetkazish hamda baholash (shu jumladan ovozli javoblarni qayta ishlash); ota-onalarni farzandining yutuqlaridan xabardor qilish; hisob xavfsizligi va akadimik halollikni ta'minlash; xizmatga oid tranzaksion xatlar yuborish (email mavjud bo'lganda).",
          "Biz shaxsiy ma'lumotlarni reklama maqsadlarida sotmaymiz va uchinchi shaxslarga marketing uchun bermaymiz.",
        ],
      },
      {
        id: "minors",
        heading: "Voyaga yetmaganlar ma'lumotlari",
        paragraphs: [
          "Platformaning ko'plab foydalanuvchilari voyaga yetmagan o'quvchilardir. Ularning akkauntlari o'quv markazi (tadmin yoki o'qituvchi) tomonidan, ota-ona yoki qonuniy vakil xabardorligida yaratiladi. Ota-onalar farzandining akkaunti va o'quv natijalarini kuzata oladi. Iltimos, kerak bo'lmagan shaxsiy ma'lumotlarni kiritmang.",
        ],
      },
      {
        id: "sharing",
        heading: "Ma'lumotlarni almashish",
        paragraphs: [
          "Shaxsiy ma'lumotlar faqat quyidagi hollarda almashiladi:",
        ],
        list: [
          "Foydalanuvchining o'z markazi doirasida (markaz admini va tegishli o'qituvchilar) — bu odatiy ishlash tartibi;",
          "Xizmat ko'rsatuvchilar: tranzaksion xatlar uchun AWS SES, sayt joylashtirish va himoya uchun Cloudflare;",
          "Google — faqat Google orqali kirish usulini tanlaganingizda shaxsingizni tasdiqlash uchun;",
          "Telegram bildirishnomalari — faqat foydalanuvchi o'zi Telegramni bog'lagan bo'lsa;",
          "Qonun talab qilsa yoki foydalanuvchi xavfsizligi uchun zarur bo'lganda.",
        ],
      },
      {
        id: "retention",
        heading: "Saqlash muddatlari",
        paragraphs: [
          "Ma'lumotlar akkaunt faol bo'lgan davrda va markaz bilan shartnoma muddati davomida saqlanadi. O'chirish so'rovi olingach, ma'lumotlar 30 kun ichida o'chiriladi yoki anonimlashtiriladi, qonunchilikda saqlash majburiy bo'lgan yozuvlar bundan mustasno (masalan, moliyaviy hujjatlar).",
        ],
      },
      {
        id: "security",
        heading: "Xavfsizlik",
        paragraphs: [
          "Parollar qaytarilmaydigan bcrypt xesh bilan saqlanadi. Kirish tokenlari httpOnly cookie'larda yotadi, ya'ni brauzer skriptlari ularga kira olmaydi. Markazlar o'rtasidagi izolatsiya dastur darajasida ham, ma'lumotlar bazasi darajasida ham (chegaralar va triggerlar orqali) ta'minlanadi. Shunga qaramay, hech bir tizim 100% xavfsiz emas — kuchli parol tanlash va login ma'lumotlarini sir saqlash sizning ham mas'uliyatingizdir.",
        ],
      },
      {
        id: "rights",
        heading: "Huquqlaringiz",
        paragraphs: [],
        list: [
          "O'z ma'lumotlaringizga kirish va ularni to'g'rilashni so'rash;",
          "Ma'lumotlarni o'chirishni (markaz admini orqali) so'rash;",
          "Yangiliklar xatlaridan istalgan vaqtda voz kechish (har bir xatda \"obunani bekor qilish\" havolasi bor);",
          "Telegram bog'lanishini istalgan vaqtda uzish;",
          "Ma'lumotlarni qayta ishlashga berilgan rozilikni qaytarib olish.",
        ],
      },
      {
        id: "cookies",
        heading: "Cookie fayllar",
        paragraphs: [
          "Platforma sessiyani saqlash va til sozlamalari uchun cookie'lardan foydalanadi. Batafsil ma'lumot uchun Cookie siyosatini o'qing.",
        ],
      },
      {
        id: "changes",
        heading: "Siyosat o'zgarishlari va bog'lanish",
        paragraphs: [
          "Ushbu siyosat o'zgarganda yangi versiya shu sahifada, yangilangan sana bilan e'lon qilinadi. Maxfiylik bo'yicha savollaringiz uchun quyidagi aloqa kanallaridan birini tanlang — biz markazingiz bilan hamkorlikda murojaatingizni ko'rib chiqamiz.",
        ],
      },
    ],
  },
  terms: {
    title: "Foydalanish shartlari",
    updatedAt: UPDATED.uz,
    intro:
      "Ushbu Foydalanish shartlari Proficio platformasidan foydalanish qoidalarini belgilaydi. Platformaga kirish orqali siz ushbu shartlarga rozilik bildirasiz. Agar biror bandga rozi bo'lmasangiz, platformadan foydalanmang.",
    sections: [
      {
        id: "general",
        heading: "Umumiy qoidalar",
        paragraphs: [
          "Proficio — o'quv markazlari uchun o'quv jarayonini boshqarish platformasi (guruhlar, davomat, to'lovlar, ballar, testlar, mock imtihonlar, videodarslar va maqolalar). Platforma markazlarga xizmat ko'rsatadi; o'quvchilar bilan munosabatlar (o'quv haqi, jadval, ichki qoidalar) har bir markaz bilan tuziladigan alohida kelishuv va markazning o'z qoidalari bilan tartibga solinadi.",
        ],
      },
      {
        id: "service",
        heading: "Xizmat tavsifi",
        paragraphs: [],
        list: [
          "Markaz adminlari va o'qituvchilari uchun: guruhlar, davomat, to'lovlar, ballar uyini va statistika;",
          "O'quvchilar uchun: testlar va mock imtihonlar (veb yoki desktop ilovada), videodarslar, natijalar tarixi;",
          "Ota-onalar uchun: farzandining davomat, to'lov va ballari bo'yicha xabardorlik;",
          "Ixtiyoriy bildirishnomalar: email va (bog'lagan bo'lsa) Telegram orqali.",
        ],
      },
      {
        id: "accounts",
        heading: "Akkauntlar va kirish",
        paragraphs: [],
        list: [
          "Akkauntlar faqat o'quv markazi tomonidan yaratiladi — ochiq ro'yxatdan o'tish mavjud emas. Login va vaqtinchalik parolni markaz beradi;",
          "Vaqtinchalik parol birinchi kirishda almashtirilishi shart;",
          "Login ma'lumotlaringizni sir saqlang — akkauntingiz ostidagi barcha harakatlar sizning nomingizdan amalga oshirilgan hisoblanadi;",
          "Email ixtiyoriy: emaili bo'lmagan akkauntlar ham to'liq ishlaydi, faqat parol tiklash xati yuborilmaydi (parolni markaz admini tiklaydi).",
        ],
      },
      {
        id: "students",
        heading: "O'quvchilarning majburiyatlari",
        paragraphs: [],
        list: [
          "To'g'ri va dolzarb ma'lumotlarni taqdim etish;",
          "Davomat va to'lov majburiyatlarini markaz bilan kelishuvga muvofiq bajarish;",
          "Akademik halollik: test va imtihonlarda ko'chirish, yordamchi materiallardan foydalanish va boshqa aldash shakllari taqiqlanadi. Platforma anti-cheat hodisalarini yozib boradi;",
          "Speaking imtihonlarida ovozli javoblar baholash uchun yozib olinadi — imtihonni topshirish orqali siz ushbu yozuvning faqat baholash maqsadida qayta ishlanishiga rozilik bildirasiz.",
        ],
      },
      {
        id: "payments",
        heading: "To'lovlar va qaytarishlar",
        paragraphs: [
          "O'quv haqi va boshqa to'lovlar miqdori hamda tartibi markaz tomonidan belgilanadi. Platforma to'lovlarni hisobga oladi va yozuvlarni yuritadi; ba'zi xaridlar ( pullik testlar, videodarslar) markaz tomonidan qo'lda tasdiqlangach faollashadi. Qaytarishlar markazning o'z kelishuvi va amaldagi qonunchilikka muvofiq markaz orqali amalga oshiriladi.",
        ],
      },
      {
        id: "content",
        heading: "Kontent va intellektual mulk",
        paragraphs: [
          "Platforma kutubxonasi (umumiy testlar, mock imtihonlar, videodarslar, maqolalar va dizayn) Proficio yoki uning litsenzorlarining mulki bo'lib, faqat shaxsiy o'quv maqsadlarida foydalanish uchun litsenziyalanadi. Imtihon mazmunini ko'chirib olish, tarqatish yoki qayta sotish taqiqlanadi.",
          "Siz kiritgan javoblar va yozuvlar xizmatni ko'rsatish va baholash uchun zarur hajmda ishlatiladi; siz ularga bo'lgan huquqlaringizni saqlab qolasiz.",
        ],
      },
      {
        id: "prohibited",
        heading: "Taqiqlangan harakatlar",
        paragraphs: [],
        list: [
          "Boshqa foydalanuvchilarning akkauntlariga ruxsatsiz kirish;",
          "Login ma'lumotlaringizni uchinchi shaxslarga berish;",
          "Platformani buzish, ortiqcha yuklash yoki uning xavfsizligini chetlab o'tishga urinish;",
          "Yolg'on ma'lumot tarqatish, boshqa shaxs nomidan harakat qilish;",
          "Zararli kontent yuklash yoki xizmatdan qonunga zid maqsadlarda foydalanish.",
        ],
      },
      {
        id: "liability",
        heading: "Xizmat mavjudligi va javobgarlik",
        paragraphs: [
          "Platforma uzluksiz ishlashi uchun oqilona choralar ko'riladi, biroq texnik xizmat, yangilanishlar yoki kutilmagan holatlar paytida vaqtincha uzilishlar mumkin. Qonun ruxsat bergan maksimal darajada, Proficio bilvosita zararlar, boy berilgan foydalar va markazlar tomonidan mustaqil qabul qilingan qarorlar (masalan, baholar yoki to'lov holatlari bo'yicha) uchun javobgar bo'lmaydi.",
        ],
      },
      {
        id: "changes",
        heading: "O'zgarishlar va bog'lanish",
        paragraphs: [
          "Ushbu shartlar o'zgarganda yangi versiya shu sahifada, yangilangan sana bilan e'lon qilinadi va e'lon qilingan paytdan kuchga kiradi. Shartlar bo'yicha savollaringiz uchun quyidagi aloqa kanallaridan foydalaning.",
        ],
      },
    ],
  },
  cookies: {
    title: "Cookie siyosati",
    updatedAt: UPDATED.uz,
    intro:
      "Ushbu Cookie siyosati Proficio platformasida ishlatiladigan cookie'lar va shunga o'xshash texnologiyalar haqida ma'lumot beradi. Cookie — bu brauzeringizda saqlanadigan kichik matnli fayl bo'lib, saytga sizni eslab qolishga (masalan, sessiyangizni) yordam beradi.",
    sections: [
      {
        id: "what",
        heading: "Cookie nima va u nima uchun kerak",
        paragraphs: [
          "Cookielar platformaning ishlashi uchun zarur: ular siz tizimga kirganingizni eslab qoladi, tilingizni saqlaydi va saytni xavfsiz saqlashga yordam beradi. Biz reklama cookie'lari yoki foydalanuvchilarni kuzatuvchi uchinchi tomon marketing vositalaridan foydalanmaymiz.",
        ],
      },
      {
        id: "essential",
        heading: "Biz ishlatadigan cookie'lar",
        paragraphs: [
          "Quyidagi cookie'larning barchasi platformaning ishlashi uchun zarur (\"muhim\" cookie'lar) va ularsiz kirish hamda ko'plab funksiyalar ishlamaydi:",
        ],
        list: [
          "`pf_at` — kirish sessiyasi (access token), muddati 15 daqiqa. Parolingiz kabi, u httpOnly rejimida saqlanadi (brauzer skriptlari uni o'qiy olmaydi);",
          "`pf_rt` — yangilash tokeni, muddati 30 kun. Sessiyani avtomatik yangilaydi;",
          "`pf_role` — interfeys uchun rol belgisi, muddati 30 kun. Faqat ko'rinishni moslash uchun ishlatiladi; haqiqiy ruxsatlar har doim serverda tekshiriladi;",
          "`pf_ac` — faqat platforma egasi uchun: faoliyat yuritayotgan markaz identifikatori, muddati 30 kun;",
          "`pf_google_oauth` (HTTPS da `__Host-pf_google_oauth`) — Google orqali kirish so'rovini tekshirish uchun vaqtinchalik cookie, muddati 10 daqiqa;",
          "`NEXT_LOCALE` — til tanlovi (o'zbek yoki ingliz tili).",
        ],
      },
      {
        id: "third-party",
        heading: "Uchinchi tomon cookie'lari",
        paragraphs: [
          "Sayt Cloudflare xizmati orqali himoyalangan. Cloudflare botlar va soxta so'rovlardan himoya qilish uchun o'zining texnik cookie'larini (masalan, `cf_clearance`) o'rnatishi mumkin. Ushbu cookie'lar biz tomonidan nazorat qilinmaydi va Cloudflare maxfiylik siyosatiga bo'ysunadi.",
        ],
      },
      {
        id: "managing",
        heading: "Cookie'larni boshqarish",
        paragraphs: [
          "Cookie'larni brauzer sozlamalarida istalgan vaqtda ko'rishingiz, o'chirishingiz yoki bloklashingiz mumkin. E'tibor bering: muhim cookie'larni bloklash tizimga kirishni imkonsiz qiladi — sessiya ma'lumotlari saqlanmagani uchun har bir sahifa kirish ekraniga qaytadi. Til cookie'sini o'chirilsa, til har safar standart tilga (o'zbek tiliga) qaytadi.",
        ],
      },
      {
        id: "changes",
        heading: "O'zgarishlar va bog'lanish",
        paragraphs: [
          "Ushbu siyosat o'zgarganda yangi versiya shu sahifada, yangilangan sana bilan e'lon qilinadi. Cookie'lar bo'yicha savollaringiz uchun quyidagi aloqa kanallaridan foydalaning.",
        ],
      },
    ],
  },
};

const EN: Record<LegalDocId, LegalDoc> = {
  privacy: {
    title: "Privacy Policy",
    updatedAt: UPDATED.en,
    intro:
      "This Privacy Policy explains what personal data the Proficio platform — the website, the management panel for learning centers, and the desktop app — collects, how it is used, and how it is protected. By using the platform, you agree to this policy.",
    sections: [
      {
        id: "general",
        heading: "General provisions",
        paragraphs: [
          "Proficio is a multi-center management platform for learning centers. Each learning center is the controller of its own users' data (teachers, students, and parents); Proficio processes that data on the center's behalf.",
          "Data is strictly separated between centers: a user of one center can never access another center's data. The platform library (shared tests, videos, and articles) is the exception — it is open to all centers.",
        ],
      },
      {
        id: "data-collected",
        heading: "Data we collect",
        paragraphs: ["We collect only the data needed to provide the service:"],
        list: [
          "Account data: name, username, and an optional email address;",
          "If you choose Google sign-in: your unique Google account identifier and verified email address;",
          "Learning data: group, attendance, payment history, points and rewards history;",
          "Test results: answers, grades, and audio recordings from speaking sections;",
          "Parent–child links (so parents can follow their child's progress);",
          "Technical data: sign-in history, device and browser type, a hashed IP address;",
          "Preferences: notification settings, language, and an optional Telegram link if you choose to connect it.",
        ],
      },
      {
        id: "purpose",
        heading: "How we use data",
        paragraphs: [
          "Data is used to: create accounts and provide access; run attendance, payments, and points; deliver and grade tests and mock exams (including processing speaking recordings); keep parents informed about their child's progress; secure accounts and academic integrity; and send transactional service emails (where an email address exists).",
          "We do not sell personal data or share it with third parties for marketing.",
        ],
      },
      {
        id: "minors",
        heading: "Children's data",
        paragraphs: [
          "Many platform users are minor students. Their accounts are created by their learning center (an administrator or teacher) with a parent or legal guardian's knowledge. Parents can follow their child's account and progress. Please do not submit unnecessary personal data.",
        ],
      },
      {
        id: "sharing",
        heading: "Sharing of data",
        paragraphs: ["Personal data is shared only in these cases:"],
        list: [
          "Within your own center (center administrators and relevant teachers) — this is the normal way the service works;",
          "Service providers: AWS SES for transactional email, Cloudflare for hosting and security;",
          "Google — to authenticate you when you choose Google sign-in;",
          "Telegram notifications — only if you voluntarily link Telegram;",
          "When required by law or necessary for user safety.",
        ],
      },
      {
        id: "retention",
        heading: "Retention",
        paragraphs: [
          "Data is kept while the account is active and for the duration of the center's contract. After an erasure request, data is deleted or anonymized within 30 days, except records we are legally required to retain (such as financial documents).",
        ],
      },
      {
        id: "security",
        heading: "Security",
        paragraphs: [
          "Passwords are stored as one-way bcrypt hashes. Sign-in tokens live in httpOnly cookies that browser scripts cannot read. Isolation between centers is enforced at both the application and database layers. No system is 100% secure, however — choosing a strong password and keeping your credentials private is also your responsibility.",
        ],
      },
      {
        id: "rights",
        heading: "Your rights",
        paragraphs: [],
        list: [
          "Access your data and request corrections;",
          "Request deletion of your data (through your center administrator);",
          "Opt out of news emails at any time (every email contains an unsubscribe link);",
          "Unlink Telegram at any time;",
          "Withdraw consent for data processing.",
        ],
      },
      {
        id: "cookies",
        heading: "Cookies",
        paragraphs: [
          "The platform uses cookies to maintain your session and language preference. See the Cookie Policy for details.",
        ],
      },
      {
        id: "changes",
        heading: "Policy changes and contact",
        paragraphs: [
          "When this policy changes, the new version is published on this page with an updated date. For privacy questions, use one of the contact channels below — we will review your request together with your center.",
        ],
      },
    ],
  },
  terms: {
    title: "Terms of Service",
    updatedAt: UPDATED.en,
    intro:
      "These Terms of Service govern your use of the Proficio platform. By accessing the platform, you agree to these terms. If you do not agree with any part, please do not use the platform.",
    sections: [
      {
        id: "general",
        heading: "General provisions",
        paragraphs: [
          "Proficio is a learning-management platform for learning centers (groups, attendance, payments, points, tests, mock exams, video lessons, and articles). The platform serves centers; each student's relationship with their center (tuition, schedule, internal rules) is governed by their separate agreement with that center and the center's own rules.",
        ],
      },
      {
        id: "service",
        heading: "Description of the service",
        paragraphs: [],
        list: [
          "For center administrators and teachers: groups, attendance, payments, points, and statistics;",
          "For students: tests and mock exams (web or desktop app), video lessons, results history;",
          "For parents: visibility into their child's attendance, payments, and points;",
          "Optional notifications by email and (if linked) Telegram.",
        ],
      },
      {
        id: "accounts",
        heading: "Accounts and access",
        paragraphs: [],
        list: [
          "Accounts are created only by learning centers — there is no public self-registration. Your center provides your username and a temporary password;",
          "A temporary password must be changed at first sign-in;",
          "Keep your credentials secret — actions performed under your account are attributed to you;",
          "Email is optional: accounts without an email work fully, except password-reset emails cannot be sent (your center admin resets the password instead).",
        ],
      },
      {
        id: "students",
        heading: "Student responsibilities",
        paragraphs: [],
        list: [
          "Provide accurate and up-to-date information;",
          "Meet attendance and payment obligations under your agreement with your center;",
          "Academic integrity: cheating, use of unauthorized aids, and other deception in tests and exams are prohibited. The platform logs anti-cheat events;",
          "Speaking exams are audio-recorded for grading — by taking such an exam you consent to that recording being processed for grading purposes.",
        ],
      },
      {
        id: "payments",
        heading: "Payments and refunds",
        paragraphs: [
          "Tuition amounts and payment terms are set by your center. The platform records payments and keeps the books; some purchases (paid tests, video lessons) are activated after manual confirmation by the center. Refunds are handled by your center under its agreement with you and applicable law.",
        ],
      },
      {
        id: "content",
        heading: "Content and intellectual property",
        paragraphs: [
          "The platform library (shared tests, mock exams, video lessons, articles, and design) belongs to Proficio or its licensors and is licensed for personal learning use only. Copying, redistributing, or reselling exam content is prohibited.",
          "Your answers and recordings are used to the extent necessary to deliver the service and grade your work; you retain your rights in them.",
        ],
      },
      {
        id: "prohibited",
        heading: "Prohibited conduct",
        paragraphs: [],
        list: [
          "Accessing other users' accounts without authorization;",
          "Sharing your credentials with third parties;",
          "Attempting to disrupt the service, overload it, or bypass its security;",
          "Spreading false information or acting under someone else's identity;",
          "Uploading harmful content or using the service for unlawful purposes.",
        ],
      },
      {
        id: "liability",
        heading: "Availability and liability",
        paragraphs: [
          "We take reasonable measures to keep the platform available, but temporary interruptions may occur during maintenance, updates, or unforeseen events. To the maximum extent permitted by law, Proficio is not liable for indirect damages, lost profits, or decisions taken independently by centers (such as grades or payment statuses).",
        ],
      },
      {
        id: "changes",
        heading: "Changes and contact",
        paragraphs: [
          "When these terms change, the new version is published on this page with an updated date and takes effect upon publication. For questions about these terms, use one of the contact channels below.",
        ],
      },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    updatedAt: UPDATED.en,
    intro:
      "This Cookie Policy explains which cookies and similar technologies the Proficio platform uses. A cookie is a small text file stored in your browser that helps the site remember you (for example, your session).",
    sections: [
      {
        id: "what",
        heading: "What cookies are and why we use them",
        paragraphs: [
          "Cookies are necessary for the platform to work: they remember that you are signed in, store your language, and help keep the site secure. We do not use advertising cookies or third-party marketing trackers.",
        ],
      },
      {
        id: "essential",
        heading: "Cookies we use",
        paragraphs: [
          "All of the following cookies are strictly necessary (\"essential\") — sign-in and many features do not work without them:",
        ],
        list: [
          "`pf_at` — session access token, 15-minute lifetime. Like your password, it is stored httpOnly (browser scripts cannot read it);",
          "`pf_rt` — refresh token, 30-day lifetime. Keeps your session renewed automatically;",
          "`pf_role` — role hint for the interface, 30-day lifetime. Used only to adapt the UI; real permissions are always checked on the server;",
          "`pf_ac` — acting-center identifier for the platform owner only, 30-day lifetime;",
          "`pf_google_oauth` (`__Host-pf_google_oauth` over HTTPS) — temporary cookie for verifying the Google sign-in request, 10-minute lifetime;",
          "`NEXT_LOCALE` — language preference (Uzbek or English).",
        ],
      },
      {
        id: "third-party",
        heading: "Third-party cookies",
        paragraphs: [
          "The site is protected through Cloudflare. Cloudflare may set its own technical cookies (such as `cf_clearance`) to defend against bots and abusive requests. Those cookies are not controlled by us and are governed by Cloudflare's privacy policy.",
        ],
      },
      {
        id: "managing",
        heading: "Managing cookies",
        paragraphs: [
          "You can view, delete, or block cookies in your browser settings at any time. Please note: blocking essential cookies makes sign-in impossible — without session data every page returns to the sign-in screen. If the language cookie is removed, the language falls back to the default (Uzbek) each visit.",
        ],
      },
      {
        id: "changes",
        heading: "Changes and contact",
        paragraphs: [
          "When this policy changes, the new version is published on this page with an updated date. For questions about cookies, use one of the contact channels below.",
        ],
      },
    ],
  },
};

export function getLegalDoc(locale: string, id: LegalDocId): LegalDoc {
  return (locale === "en" ? EN : UZ)[id];
}

export function isLegalLocale(locale: string): locale is Locale {
  return locale === "uz" || locale === "en";
}
