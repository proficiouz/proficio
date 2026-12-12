/**
 * Prodakshan seed — HECH QANDAY demo ma'lumot yaratmaydi.
 * Faqat: tizim sozlamalari + bitta super admin akkaunt.
 *
 * Ishga tushirish: npm run seed:init
 * Idempotent: qayta ishga tushirilsa dublikat yaratmaydi va parolni o'zgartirmaydi.
 *
 * Demo ma'lumot kerak bo'lsa (dev uchun): npm run seed
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';
import { usernameBaseFromEmail } from '../src/common/username.util';

const prisma = new PrismaClient();

/// TEMP-PHASE1 (prompt §5.7): Center #1 rows (settings) use the
/// migration-fixed id; the platform super_admin has centerId = NULL.
const CENTER_ONE_ID = '00000000-0000-4000-8000-000000000001';

async function main() {
  // Phase 3 (§11.7): email is optional; SEED_SUPER_ADMIN_USERNAME wins when set.
  const emailRaw = (process.env.SEED_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const email = emailRaw || null;
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  const name = process.env.SEED_SUPER_ADMIN_NAME || 'Super Admin';
  const username =
    (process.env.SEED_SUPER_ADMIN_USERNAME || '').trim().toLowerCase() ||
    (email ? usernameBaseFromEmail(email, 'platform') : 'platform.superadmin');

  if (!password) {
    throw new Error(".env da SEED_SUPER_ADMIN_PASSWORD ko'rsatilmagan");
  }

  // --- Tizim sozlamalari ---
  await prisma.setting.upsert({
    where: { centerId_key: { centerId: CENTER_ONE_ID, key: 'teacherPointLimit' } },
    update: {},
    create: { centerId: CENTER_ONE_ID, key: 'teacherPointLimit', value: 20 },
  });
  await prisma.setting.upsert({
    where: { centerId_key: { centerId: CENTER_ONE_ID, key: 'initialPoints' } },
    update: {},
    create: { centerId: CENTER_ONE_ID, key: 'initialPoints', value: 100 },
  });

  // --- Super admin (platform owner: centerId NULL) ---
  // Email berilgan bo'lsa tasdiqlangan deb belgilanadi (gate super adminning
  // o'zini ham bloklaydi); emailsiz akkaunt uchun gate qo'llanmaydi.
  const existing = await prisma.user.findUnique({ where: { username } });
  if (existing) {
    console.log(`Super admin allaqachon mavjud: ${username} (parol o'zgartirilmadi)`);
  } else {
    await prisma.user.create({
      data: {
        name,
        centerId: null,
        username,
        email,
        emailVerifiedAt: email ? new Date() : null,
        passwordHash: await bcrypt.hash(password, 12),
        role: 'super_admin',
      },
    });
    console.log(`Super admin yaratildi: ${username}${email ? ` (${email})` : ''}`);
  }

  const counts = {
    foydalanuvchi: await prisma.user.count(),
    guruh: await prisma.group.count(),
    test: await prisma.test.count(),
  };
  console.log('Bazadagi yozuvlar:', counts);
  console.log("\nTayyor. Endi tizimga super admin sifatida kiring va admin/o'qituvchi qo'shing.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
