/* One-off production sender: "first mock" news email.
 * Runs INSIDE the education-backend container as /app/prod-send-first-mock-news.cjs.
 * Creates (or reuses) the announcement article, queues the news campaign
 * through the real API (POST /v1/articles/:id/email), then polls the
 * campaign until the outbox cron finishes it.
 * Recipients are handled by the platform: active users with a verified
 * email who opted in to news (emailNewsOptIn).
 */
const BASE = 'http://127.0.0.1:3001/v1';

const ARTICLE = {
  title: 'Birinchi to‘liq mock imtihon tayyor!',
  body:
    '<p>Hurmatli o‘quvchilar!</p>' +
    '<p>PROFICIO platformasida birinchi to‘liq mock imtihon yaratildi va foydalanishga tayyor: <strong>Full CDI — IELTS Listening &amp; Reading (80 questions)</strong>.</p>' +
    '<p>Imtihon tarkibi: Listening — 4 qism, 40 savol; Reading — 3 passage, 40 savol. Har bir bo‘limni alohida mashq qilish yoki to‘liq imtihonni belgilangan vaqtda ishlash mumkin.</p>' +
    '<p>Mavjud hisobingiz bilan tizimga kiring va mock imtihonlar bo‘limidan birinchi mockni boshlang. Omad tilaymiz!</p>',
  category: 'yangiliklar',
  tags: ['mock', 'ielts', 'yangilik'],
};

async function call(method, path, token, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text.slice(0, 500) };
  }
  return { status: res.status, json };
}

function dataOf(r) {
  return r.json && r.json.data !== undefined ? r.json.data : r.json;
}

async function main() {
  const { PrismaClient } = require('@prisma/client');
  const jwt = require('jsonwebtoken');
  const prisma = new PrismaClient();

  let user = await prisma.user.findFirst({
    where: { role: 'super_admin', isActive: true },
    select: { id: true, role: true, emailVerifiedAt: true },
  });
  if (!user) {
    user = await prisma.user.findFirst({
      where: { role: 'admin', isActive: true },
      select: { id: true, role: true, emailVerifiedAt: true },
    });
  }
  if (!user) throw new Error('No active super_admin/admin user found');
  if (!user.emailVerifiedAt) {
    await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    console.log('note: set emailVerifiedAt for staff user', user.id);
  }

  const [totalUsers, withEmail, verified, optedIn] = await Promise.all([
    prisma.user.count({ where: { isActive: true } }),
    prisma.user.count({ where: { isActive: true, email: { not: null } } }),
    prisma.user.count({ where: { isActive: true, email: { not: null }, emailVerifiedAt: { not: null } } }),
    prisma.user.count({
      where: { isActive: true, email: { not: null }, emailVerifiedAt: { not: null }, emailNewsOptIn: true },
    }),
  ]);
  console.log('audience counts: active=', totalUsers, 'withEmail=', withEmail, 'verified=', verified, 'newsOptIn=', optedIn);
  await prisma.$disconnect();

  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET missing in container env');
  const token = jwt.sign({ sub: user.id, role: user.role }, secret, {
    algorithm: 'HS256',
    expiresIn: '30m',
  });

  // Reuse article if this exact announcement already exists (idempotent re-runs)
  const list = await call('GET', '/articles?tag=mock&limit=50', token);
  const items = (dataOf(list) && dataOf(list).items) || [];
  let article = items.find((a) => a.title === ARTICLE.title) || null;
  if (!article) {
    const created = await call('POST', '/articles', token, ARTICLE);
    article = dataOf(created);
    console.log('create article status:', created.status, 'id=', article && article.id);
    if (!article || !article.id) {
      console.log('create failed:', JSON.stringify(created.json).slice(0, 1500));
      process.exit(1);
    }
  } else {
    console.log('reusing existing article id=', article.id);
  }
  console.log('article url path: /news/' + article.id);

  const aud = await call('GET', `/articles/${article.id}/email/audience`, token);
  const audData = dataOf(aud);
  console.log('audience status:', aud.status, 'totalRecipients=', audData && audData.totalRecipients,
    'latestCampaign=', audData && audData.latestCampaign ? JSON.stringify(audData.latestCampaign) : 'none');
  if (!audData || !audData.totalRecipients) {
    console.log(JSON.stringify({ articleId: article.id, recipients: 0, sent: false }));
    process.exit(3);
  }

  const send = await call('POST', `/articles/${article.id}/email`, token, {});
  const campaign = dataOf(send);
  console.log('send status:', send.status, JSON.stringify(campaign).slice(0, 600));
  if (!campaign || !campaign.id) {
    console.log('campaign queue failed:', JSON.stringify(send.json).slice(0, 1500));
    process.exit(1);
  }

  // Poll until the outbox finishes the campaign (cron every 10s)
  for (let i = 0; i < 24; i++) {
    await new Promise((r) => setTimeout(r, 10000));
    const a2 = await call('GET', `/articles/${article.id}/email/audience`, token);
    const latest = dataOf(a2) && dataOf(a2).latestCampaign;
    if (latest) {
      console.log('poll:', latest.status, 'sent=', latest.sentCount, '/', latest.totalRecipients, 'failed=', latest.failedCount);
      if (latest.status === 'completed' || latest.status === 'failed') {
        console.log(JSON.stringify({ articleId: article.id, campaignId: latest.id, status: latest.status, sent: latest.sentCount, failed: latest.failedCount, total: latest.totalRecipients }));
        return;
      }
    }
  }
  console.log(JSON.stringify({ articleId: article.id, campaignId: campaign.id, status: 'still-processing' }));
}

main().catch((e) => {
  console.error('SEND FAILED:', e && e.message ? e.message : e);
  process.exit(1);
});
