/**
 * Seed — dastlabki ma'lumotlar.
 * Ishga tushirish: npm run seed
 * Skript idempotent: qayta ishga tushirilsa dublikat yaratmaydi.
 */
import {
  PrismaClient,
  Role,
  TestType,
  TestSection,
  QuestionType,
  PaymentState,
  AttendanceState,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import 'dotenv/config';
import { usernameBaseFromEmail } from '../src/common/username.util';

const prisma = new PrismaClient();

/// TEMP-PHASE1 (prompt §5.7): demo users live in Center #1 (migration-fixed
/// id); the platform super_admin has centerId = NULL. Phase 2/3 seed updates
/// move this to explicit center provisioning.
const CENTER_ONE_ID = '00000000-0000-4000-8000-000000000001';

const LINK_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function linkCode(): string {
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += LINK_CHARS[Math.floor(Math.random() * LINK_CHARS.length)];
  }
  return out;
}

async function upsertUser(opts: {
  name: string;
  email: string;
  password: string;
  role: Role;
}) {
  const passwordHash = await bcrypt.hash(opts.password, 10);
  const isSuperAdmin = opts.role === 'super_admin';
  return prisma.user.upsert({
    where: { email: opts.email },
    update: {},
    // Demo akkauntlar tasdiqlangan bo'ladi — aks holda verified-email gate ularni bloklaydi.
    // Phase 1: super_admin — platform (centerId NULL, platform.<local>);
    // everyone else — Center #1 (proficio.<local>). TEMP-PHASE1 (§5.7).
    create: {
      name: opts.name,
      centerId: isSuperAdmin ? null : CENTER_ONE_ID,
      username: usernameBaseFromEmail(opts.email, isSuperAdmin ? 'platform' : 'proficio'),
      email: opts.email,
      emailVerifiedAt: new Date(),
      passwordHash,
      role: opts.role,
    },
  });
}

async function ensureStudentProfile(userId: string, groupId: string | null, isApproved: boolean, initialPoints: number) {
  const existing = await prisma.studentProfile.findUnique({ where: { userId } });
  if (existing) return existing;
  const profile = await prisma.studentProfile.create({
    data: { centerId: CENTER_ONE_ID, userId, groupId, isApproved, currentPoints: initialPoints, linkCode: linkCode() },
  });
  await prisma.pointsLog.create({
    data: { centerId: CENTER_ONE_ID, studentId: userId, change: initialPoints, reason: "Boshlang'ich ball" },
  });
  await prisma.notification.create({
    data: {
      centerId: CENTER_ONE_ID,
      userId,
      type: 'points',
      text: `Xush kelibsiz! Sizga boshlang'ich ${initialPoints} ball berildi.`,
    },
  });
  return profile;
}

async function main() {
  // --- Sozlamalar ---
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

  // --- Foydalanuvchilar ---
  const superAdmin = await upsertUser({
    name: process.env.SEED_SUPER_ADMIN_NAME || 'Super Admin',
    email: (process.env.SEED_SUPER_ADMIN_EMAIL || 'superadmin@demo.proficio.uz').toLowerCase(),
    password: process.env.SEED_SUPER_ADMIN_PASSWORD || 'Super123!',
    role: 'super_admin',
  });
  const admin = await upsertUser({
    name: 'Aziza Admin',
    email: 'admin@demo.proficio.uz',
    password: 'Admin123!',
    role: 'admin',
  });
  const teacher = await upsertUser({
    name: 'Jasur Karimov (ustoz)',
    email: 'teacher@demo.proficio.uz',
    password: 'Teacher123!',
    role: 'teacher',
  });

  // --- Guruh ---
  let group = await prisma.group.findFirst({ where: { name: 'IELTS Foundation A' } });
  if (!group) {
    group = await prisma.group.create({
      data: {
        centerId: CENTER_ONE_ID,
        name: 'IELTS Foundation A',
        teacherId: teacher.id,
        schedule: [
          { day: 'mon', startTime: '14:00', endTime: '16:00' },
          { day: 'wed', startTime: '14:00', endTime: '16:00' },
          { day: 'fri', startTime: '14:00', endTime: '16:00' },
        ],
      },
    });
  }

  // --- O'quvchilar ---
  const student1 = await upsertUser({ name: 'Dilnoza Rahimova', email: 'student@demo.proficio.uz', password: 'Student123!', role: 'student' });
  const student2 = await upsertUser({ name: 'Bekzod Toshpulatov', email: 'student2@demo.proficio.uz', password: 'Student123!', role: 'student' });
  const student3 = await upsertUser({ name: 'Madina Yusupova', email: 'student3@demo.proficio.uz', password: 'Student123!', role: 'student' });

  await ensureStudentProfile(student1.id, group.id, true, 100);
  await ensureStudentProfile(student2.id, group.id, false, 100);
  await ensureStudentProfile(student3.id, group.id, false, 100);

  // --- Ota-ona (student1 ga bog'langan) ---
  const parent = await upsertUser({ name: 'Rahimov Akmal (ota)', email: 'parent@demo.proficio.uz', password: 'Parent123!', role: 'parent' });
  await prisma.parentStudent.upsert({
    where: { parentUserId_studentId: { parentUserId: parent.id, studentId: student1.id } },
    update: {},
    create: { centerId: CENTER_ONE_ID, parentUserId: parent.id, studentId: student1.id },
  });

  // --- Joriy oy uchun to'lovlar ---
  const now = new Date();
  const month = now.getUTCMonth() + 1;
  const year = now.getUTCFullYear();
  const payments: Array<{ studentId: string; state: PaymentState; amount: number; note?: string }> = [
    { studentId: student1.id, state: 'paid', amount: 500000 },
    { studentId: student2.id, state: 'unpaid', amount: 0 },
    { studentId: student3.id, state: 'partial', amount: 250000, note: 'Qolgan qismi oy oxirigacha' },
  ];
  for (const p of payments) {
    await prisma.payment.upsert({
      where: { studentId_month_year: { studentId: p.studentId, month, year } },
      update: {},
      create: { centerId: CENTER_ONE_ID, studentId: p.studentId, month, year, state: p.state, amount: p.amount, note: p.note, markedById: admin.id },
    });
  }

  // --- Bugungi davomat ---
  const today = new Date(new Date().toISOString().slice(0, 10));
  const attendance: Array<{ studentId: string; state: AttendanceState }> = [
    { studentId: student1.id, state: 'present' },
    { studentId: student2.id, state: 'late' },
    { studentId: student3.id, state: 'absent' },
  ];
  for (const a of attendance) {
    await prisma.attendance.upsert({
      where: { studentId_groupId_date: { studentId: a.studentId, groupId: group.id, date: today } },
      update: {},
      create: { centerId: CENTER_ONE_ID, studentId: a.studentId, groupId: group.id, date: today, state: a.state, markedById: teacher.id },
    });
  }

  // --- Multilevel (CEFR) test ---
  const mlTitle = 'Multilevel Mock Test #1';
  let ml = await prisma.test.findFirst({ where: { title: mlTitle } });
  if (!ml) {
    ml = await prisma.test.create({
      data: {
        type: 'multilevel' as TestType,
        title: mlTitle,
        level: 'B1-B2',
        isDemo: false,
        durationMinutes: 45,
      },
    });
    await prisma.question.createMany({
      data: [
        { testId: ml.id, section: 'listening' as TestSection, type: 'multiple_choice' as QuestionType, prompt: 'Where does the conversation take place?', options: ['at a bank', 'at a station', 'at a hotel'], correctAnswer: 'at a station', maxScore: 1 },
        { testId: ml.id, section: 'reading' as TestSection, type: 'multiple_choice' as QuestionType, prompt: 'Choose the correct option: She ___ in Tashkent since 2019.', options: ['lives', 'has lived', 'is living'], correctAnswer: 'has lived', maxScore: 1 },
        { testId: ml.id, section: 'reading' as TestSection, type: 'short_answer' as QuestionType, prompt: 'Complete: I look forward to ___ from you. (one word)', correctAnswer: 'hearing', maxScore: 1 },
        { testId: ml.id, section: 'writing' as TestSection, type: 'essay' as QuestionType, prompt: 'Write an email to your friend inviting them to your birthday party (80-100 words).', maxScore: 10 },
        { testId: ml.id, section: 'speaking' as TestSection, type: 'speaking_prompt' as QuestionType, prompt: 'Talk about your daily routine for 1-2 minutes.', maxScore: 10 },
      ],
    });
  }

  // --- Maqolalar ---
  const artTitle = "Yangi o'quv yili uchun qabul boshlandi";
  const existingArt = await prisma.article.findFirst({ where: { title: artTitle } });
  if (!existingArt) {
    await prisma.article.createMany({
      data: [
        {
          title: artTitle,
          body: "Markazimizda IELTS, Multilevel va umumiy ingliz tili kurslariga qabul boshlandi. Birinchi dars — bepul sinov darsi. Batafsil ma'lumot uchun administratsiyaga murojaat qiling.",
          category: 'yangiliklar',
          tags: ['qabul', 'ielts', 'multilevel'],
          authorId: admin.id,
        },
        {
          title: 'IELTS Writing: eng ko\'p uchraydigan 5 xato',
          body: "1) Savolga to'liq javob bermaslik. 2) Reja tuzmasdan yozish. 3) Bir xil so'zlarni takrorlash. 4) Murakkab gaplarni noto'g'ri qurish. 5) Vaqtni noto'g'ri taqsimlash. Har biri haqida batafsil — darslarimizda.",
          category: 'maslahatlar',
          tags: ['ielts', 'writing'],
          authorId: admin.id,
        },
      ],
    });
  }

  console.log('Seed muvaffaqiyatli yakunlandi.');
  console.log('--- Kirish uchun akkauntlar ---');
  console.log(`super_admin: ${superAdmin.username} (${superAdmin.email}) / ${process.env.SEED_SUPER_ADMIN_PASSWORD || 'Super123!'}`);
  console.log('admin:       proficio.admin (admin@demo.proficio.uz) / Admin123!');
  console.log('teacher:     proficio.teacher (teacher@demo.proficio.uz) / Teacher123!');
  console.log('student:     proficio.student (student@demo.proficio.uz) / Student123! (tasdiqlangan)');
  console.log('student:     proficio.student2 (student2@demo.proficio.uz) / Student123!');
  console.log('parent:      proficio.parent (parent@demo.proficio.uz) / Parent123!');
  console.log('Login by username or email both work (Phase 3).');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
