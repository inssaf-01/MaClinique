import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { IdempotencyService } from '../src/security/idempotency.service';
import { fixture, pgOptions, testDatabase } from './fixtures';

test('PostgreSQL: idempotency covers concurrent requests, conflicting payload, expiration and rollback', pgOptions, async t => {
  const db = testDatabase(); t.after(() => db.$disconnect());
  const { doctor } = await fixture(db); const service = new IdempotencyService(db);
  const key = randomUUID(); let calls = 0;
  const work = async (tx: typeof db) => { calls++; const patient = await tx.patient.create({ data: { firstName: 'Idempotent', lastName: 'Test' } }); return { id: patient.id }; };
  const results = await Promise.all(Array.from({ length: 8 }, () => service.execute(doctor, 'patient', key, { name: 'Test' }, work)));
  assert.equal(calls, 1); assert.equal(new Set(results.map(r => r.id)).size, 1);
  await assert.rejects(service.execute(doctor, 'patient', key, { name: 'Changed' }, work), ConflictException);
  await assert.rejects(service.execute(doctor, 'patient', undefined, {}, work), BadRequestException);
  await db.idempotencyRequest.updateMany({ where: { scope: { endsWith: key } }, data: { expiresAt: new Date(0) } });
  await service.execute(doctor, 'patient', key, { name: 'Test' }, work); assert.equal(calls, 2);
  const failedKey = randomUUID(); const id = randomUUID();
  await assert.rejects(service.execute(doctor, 'patient', failedKey, {}, async tx => { await tx.patient.create({ data: { id, firstName: 'Rollback', lastName: 'Test' } }); throw new Error('simulated failure'); }));
  assert.equal(await db.patient.count({ where: { id } }), 0);
  assert.equal(await db.idempotencyRequest.count({ where: { scope: { endsWith: failedKey } } }), 0);
  await service.execute(doctor, 'patient', failedKey, {}, work); assert.equal(calls, 3);
});
