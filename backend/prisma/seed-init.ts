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

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.SEED_SUPER_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = process.env.SEED_SUPER_ADMIN_PASSWORD;
  const name = process.env.SEED_SUPER_ADMIN_NAME || 'Super Admin';

  if (!email || !password) {
    throw new Error('.env da SEED_SUPER_ADMIN_EMAIL va SEED_SUPER_ADMIN_PASSWORD ko\'rsatilmagan');
  }

  // --- Tizim sozlamalari ---
  await prisma.setting.upsert({
    where: { key: 'teacherPointLimit' },
    update: {},
    create: { key: 'teacherPointLimit', value: 20 },
  });
  await prisma.setting.upsert({
    where: { key: 'initialPoints' },
    update: {},
    create: { key: 'initialPoints', value: 100 },
  });

  // --- Super admin ---
  // Server operatori tomonidan yaratilgani uchun email tasdiqlangan deb belgilanadi
  // (aks holda verified-email gate super adminning o'zini ham bloklaydi).
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Super admin allaqachon mavjud: ${email} (parol o'zgartirilmadi)`);
  } else {
    await prisma.user.create({
      data: {
        name,
        email,
        emailVerifiedAt: new Date(),
        passwordHash: await bcrypt.hash(password, 12),
        role: 'super_admin',
      },
    });
    console.log(`Super admin yaratildi: ${email}`);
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
