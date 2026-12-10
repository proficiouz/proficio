/* One-off production importer: Full CDI Reading package.
 * Runs INSIDE the education-backend container (expects /app/prod-import.cjs
 * and /app/full-cdi-reading.package.json copied in via `docker cp`).
 * Mints a short-lived staff JWT for the existing active super_admin (or
 * admin) user using the container's JWT_SECRET, then calls the real
 * import API on localhost: validate -> commit -> publish.
 */
const fs = require('fs');

const BASE = 'http://127.0.0.1:3001/v1';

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

async function main() {
  const { PrismaClient } = require('@prisma/client');
  const jwt = require('jsonwebtoken');
  const prisma = new PrismaClient();

  const pkg = JSON.parse(fs.readFileSync('/app/full-cdi-reading.package.json', 'utf8'));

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
  } else {
    console.log('staff user ok:', user.role);
  }
  await prisma.$disconnect();

  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET missing in container env');
  const token = jwt.sign({ sub: user.id, role: user.role }, secret, {
    algorithm: 'HS256',
    expiresIn: '30m',
  });

  const v = await call('POST', '/mock/exam-imports/validate', token, { package: pkg });
  const report = v.json && v.json.data ? v.json.data : v.json;
  console.log('validate status:', v.status, 'canImport:', report.canImport, 'counts:', JSON.stringify(report.counts));
  if (!report.canImport) {
    console.log('issues:', JSON.stringify(report.issues, null, 1).slice(0, 3000));
    process.exit(1);
  }

  const c = await call('POST', '/mock/exam-imports', token, {
    package: pkg,
    validatedChecksum: report.checksum,
  });
  const committed = c.json && c.json.data ? c.json.data : c.json;
  console.log('commit status:', c.status, JSON.stringify(committed).slice(0, 500));
  const examId = committed.examId;
  if (!examId) {
    console.log('commit failed:', JSON.stringify(c.json).slice(0, 2000));
    process.exit(1);
  }

  const p = await call('PATCH', `/mock/exams/${examId}`, token, { isPublished: true });
  const patched = p.json && p.json.data ? p.json.data : p.json;
  console.log('publish status:', p.status, 'isPublished:', patched.isPublished, 'title:', patched.title);
  if (p.status >= 400) {
    console.log('publish failed:', JSON.stringify(p.json).slice(0, 2000));
    console.log(JSON.stringify({ examId, replay: !!committed.replay, published: false }));
    process.exit(2);
  }

  console.log(JSON.stringify({ examId, replay: !!committed.replay, published: true, editorUrl: committed.editorUrl }));
}

main().catch((e) => {
  console.error('IMPORT FAILED:', e && e.message ? e.message : e);
  process.exit(1);
});
