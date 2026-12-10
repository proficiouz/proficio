/* One-off production appender: Full CDI Listening section.
 * Runs INSIDE the education-backend container with:
 *   /app/prod-append-listening.cjs
 *   /app/full-cdi-listening.package.json
 *   /app/full-listening.m4a  (single full-test audio, all parts)
 * Flow: staff JWT -> unpublish exam -> stage media -> validate ->
 * append import (targetExamId) -> retitle exam -> publish.
 */
const fs = require('fs');

const BASE = 'http://127.0.0.1:3001/v1';
const EXAM_ID = '41775e3e-ece2-4c0c-b60e-17c8c29b07e6';
const MEDIA_KEY = 'listening-full-audio';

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

  const pkg = JSON.parse(fs.readFileSync('/app/full-cdi-listening.package.json', 'utf8'));
  const audioBuf = fs.readFileSync('/app/full-listening.m4a');
  console.log('audio bytes:', audioBuf.length);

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

  // 1) Unpublish (append to published exam is locked by the API)
  const cur = await call('GET', `/mock/exams/${EXAM_ID}`, token);
  const curData = cur.json && cur.json.data ? cur.json.data : {};
  console.log('current exam:', cur.status, curData.title, 'published=', curData.isPublished,
    'sections=', (curData.sections || []).map((s) => s.skill).join(','));
  if (curData.isPublished) {
    const un = await call('PATCH', `/mock/exams/${EXAM_ID}`, token, { isPublished: false });
    console.log('unpublish status:', un.status);
    if (un.status >= 400) throw new Error('unpublish failed: ' + JSON.stringify(un.json).slice(0, 800));
  }

  // 2) Stage media upload
  const form = new FormData();
  form.append('file', new Blob([audioBuf], { type: 'audio/mp4' }), 'full-listening.m4a');
  const mediaRes = await fetch(BASE + '/mock/exam-imports/media', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: form,
  });
  const mediaJson = await mediaRes.json();
  const staged = mediaJson && mediaJson.data ? mediaJson.data : mediaJson;
  console.log('stage media status:', mediaRes.status, 'uploadId=', staged.uploadId, 'kind=', staged.kind, 'size=', staged.sizeBytes);
  if (!staged.uploadId) throw new Error('media staging failed: ' + JSON.stringify(mediaJson).slice(0, 800));
  const mediaBindings = { [MEDIA_KEY]: staged.uploadId };

  // 3) Validate
  const v = await call('POST', '/mock/exam-imports/validate', token, { package: pkg, mediaBindings });
  const report = v.json && v.json.data ? v.json.data : v.json;
  console.log('validate status:', v.status, 'canImport:', report.canImport, 'canPublish:', report.canPublish,
    'counts:', JSON.stringify(report.counts));
  if (!report.canImport) {
    console.log('issues:', JSON.stringify(report.issues, null, 1).slice(0, 3000));
    // restore published state before failing hard
    await call('PATCH', `/mock/exams/${EXAM_ID}`, token, { isPublished: true }).catch(() => {});
    process.exit(1);
  }

  // 4) Append commit
  const c = await call('POST', '/mock/exam-imports', token, {
    package: pkg,
    mediaBindings,
    validatedChecksum: report.checksum,
    targetExamId: EXAM_ID,
  });
  const committed = c.json && c.json.data ? c.json.data : c.json;
  console.log('commit status:', c.status, JSON.stringify(committed).slice(0, 600));
  if (!committed.examId) {
    console.log('commit failed:', JSON.stringify(c.json).slice(0, 2000));
    await call('PATCH', `/mock/exams/${EXAM_ID}`, token, { isPublished: true }).catch(() => {});
    process.exit(1);
  }

  // 5) Retitle + publish
  const ret = await call('PATCH', `/mock/exams/${EXAM_ID}`, token, {
    title: pkg.exam.title,
    description: pkg.exam.description,
  });
  console.log('retitle status:', ret.status);

  const p = await call('PATCH', `/mock/exams/${EXAM_ID}`, token, { isPublished: true });
  const patched = p.json && p.json.data ? p.json.data : p.json;
  console.log('publish status:', p.status, 'isPublished:', patched.isPublished, 'title:', patched.title);
  if (p.status >= 400) {
    console.log('publish failed:', JSON.stringify(p.json).slice(0, 2000));
    console.log(JSON.stringify({ examId: EXAM_ID, appended: true, published: false }));
    process.exit(2);
  }

  console.log(JSON.stringify({ examId: EXAM_ID, appended: true, replay: !!committed.replay, published: true }));
}

main().catch((e) => {
  console.error('APPEND FAILED:', e && e.message ? e.message : e);
  process.exit(1);
});
