import 'reflect-metadata';
import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { ValidationPipe, UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthService } from '../src/auth/auth.service';
import { AuthController } from '../src/auth/auth.controller';
import { AuthGuard } from '../src/auth/auth.guard';
import { PasswordResetService } from '../src/auth/password-reset.service';
import { ClinicController } from '../src/clinic/clinic.controller';
import { ClinicService } from '../src/clinic/clinic.service';
import { PatientArchiveService } from '../src/clinic/patient-archive.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { IdempotencyService } from '../src/security/idempotency.service';
import { fixture, pgOptions, testDatabase } from './fixtures';

test('HTTP + PostgreSQL: cookies enforce origin; documents are atomic and replayable; disabled sessions are rejected', pgOptions, async t => {
  const db = testDatabase(); t.after(() => db.$disconnect()); const f = await fixture(db);
  const module = await Test.createTestingModule({ controllers: [AuthController, ClinicController], providers: [AuthService, AuthGuard, ClinicService, PatientArchiveService, IdempotencyService, { provide: PrismaService, useValue: db }, { provide: PasswordResetService, useValue: {} }] }).compile();
  const app = module.createNestApplication({ logger: false }); app.setGlobalPrefix('api'); app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidUnknownValues: true }));
  await app.listen(0, '127.0.0.1'); t.after(() => app.close()); const base = await app.getUrl();
  const email = (await db.user.findUniqueOrThrow({ where: { id: f.doctor.userId } })).email;
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: 'Test-password-123!' }) });
  assert.equal(login.status, 201); const session = await login.json() as { accessToken: string };
  const cookie = login.headers.get('set-cookie')!.split(';')[0];
  for (const origin of [undefined, 'https://untrusted.example', 'null']) {
    const response = await fetch(`${base}/api/auth/refresh`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', ...(origin ? { origin } : {}) }, body: '{}' });
    assert.equal(response.status, 403);
  }
  const trustedOrigin = new URL(process.env.WEB_ORIGIN ?? 'http://localhost:3000').origin;
  assert.equal((await fetch(`${base}/api/auth/refresh`, { method: 'POST', headers: { cookie, origin: trustedOrigin, 'content-type': 'application/json' }, body: '{}' })).status, 201);
  assert.equal((await fetch(`${base}/api/clinic/patients`)).status, 401);
  const headers = { authorization: `Bearer ${session.accessToken}`, 'content-type': 'application/json' };
  const id = randomUUID(); const key = randomUUID();
  const payload = { document: { id, title: 'HTTP fixture', type: 'REPORT', patientId: f.patient.id, doctorId: f.doctor.doctorId, isPrivate: true }, contentBase64: Buffer.from('%PDF-1.4\nHTTP\n%%EOF').toString('base64'), mimeType: 'application/pdf' };
  assert.equal((await fetch(`${base}/api/clinic/documents`, { method: 'POST', headers, body: JSON.stringify(payload) })).status, 400);
  const responses = await Promise.all([1,2].map(() => fetch(`${base}/api/clinic/documents`, { method: 'POST', headers: { ...headers, 'Idempotency-Key': key }, body: JSON.stringify(payload) })));
  for (const response of responses) { assert.equal(response.status, 201); assert.equal((await response.json() as { id: string }).id, id); }
  assert.equal(await db.documentReference.count({ where: { id } }), 1);
  const file = await fetch(`${base}/api/clinic/documents/${id}/file`, { headers });
  assert.equal(file.status, 200); assert.match(file.headers.get('cache-control')!, /no-store/); assert.deepEqual(Buffer.from(await file.arrayBuffer()), Buffer.from(payload.contentBase64, 'base64'));
  const invalidId = randomUUID();
  const invalid = await fetch(`${base}/api/clinic/documents`, { method: 'POST', headers: { ...headers, 'Idempotency-Key': randomUUID() }, body: JSON.stringify({ ...payload, document: { ...payload.document, id: invalidId }, contentBase64: Buffer.from('Not PDF').toString('base64') }) });
  assert.equal(invalid.status, 400); assert.equal(await db.documentReference.count({ where: { id: invalidId } }), 0);
  const membership = await db.organizationMember.findFirstOrThrow({ where: { userId: f.doctor.userId } });
  await db.rolePermission.deleteMany({ where: { organizationRoleId: membership.roleId!, permission: { code: 'patients:read' } } });
  await db.rolePermission.deleteMany({ where: { organizationRoleId: membership.roleId!, permission: { code: 'patients:write' } } });
  assert.equal((await fetch(`${base}/api/clinic/patients`, { headers })).status, 403);
  await db.user.update({ where: { id: f.doctor.userId }, data: { isActive: false } });
  assert.equal((await fetch(`${base}/api/clinic/documents`, { headers })).status, 401);
});

test('PostgreSQL: five simultaneous password failures lock the account; password changes revoke existing sessions', pgOptions, async t => {
  const db = testDatabase(); t.after(() => db.$disconnect()); const f = await fixture(db); const auth = new AuthService(db);
  const email = (await db.user.findUniqueOrThrow({ where: { id: f.doctor.userId } })).email;
  const session = await auth.login(email, 'Test-password-123!');
  const attempts = await Promise.allSettled(Array.from({ length: 5 }, () => auth.login(email, 'Wrong-password-123!')));
  assert.ok(attempts.every(r => r.status === 'rejected'));
  const locked = await db.user.findUniqueOrThrow({ where: { id: f.doctor.userId } });
  assert.equal(locked.failedLoginAttempts, 5); assert.equal(locked.isActive, false); assert.ok(locked.lockedAt);
  await assert.rejects(auth.authenticate(session.accessToken), UnauthorizedException);
  await assert.rejects(auth.refresh(session.refreshToken), UnauthorizedException);
  const second = await fixture(db); const secondEmail = (await db.user.findUniqueOrThrow({ where: { id: second.doctor.userId } })).email;
  const before = await auth.login(secondEmail, 'Test-password-123!');
  await auth.changePassword(second.doctor, 'Test-password-123!', 'Replacement-password-123!');
  await assert.rejects(auth.authenticate(before.accessToken), UnauthorizedException);
  await assert.rejects(auth.refresh(before.refreshToken), UnauthorizedException);
  assert.ok((await auth.login(secondEmail, 'Replacement-password-123!')).accessToken);
});
