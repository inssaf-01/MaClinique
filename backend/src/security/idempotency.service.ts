import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { AuthUser } from '../auth/auth.types';
import { PrismaService } from '../prisma/prisma.service';
import { transactionClient } from '../prisma/transaction-client';
import { decryptField, encryptField } from './field-encryption';

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'null';
}

@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  async execute<T>(actor: AuthUser, operation: string, key: string | undefined, payload: unknown, work: (db: PrismaService) => Promise<T>): Promise<T> {
    if (!key || !/^[A-Za-z0-9._:-]{16,128}$/.test(key)) throw new BadRequestException('Une clé Idempotency-Key de 16 à 128 caractères est obligatoire.');
    const scope = `${actor.userId}:${actor.organizationId}:${operation}:${key}`;
    const requestHash = createHash('sha256').update(canonical(payload)).digest('hex');
    return this.prisma.$transaction(async tx => {
      // One transaction contains both the business changes and the replay record.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${scope}, 0))`;
      const existing = await tx.idempotencyRequest.findUnique({ where: { scope } });
      const now = new Date();
      if (existing && existing.expiresAt > now) {
        if (existing.requestHash !== requestHash) throw new ConflictException('Cette clé a déjà été utilisée avec un contenu différent.');
        return JSON.parse(decryptField(existing.response)!);
      }
      if (existing) await tx.idempotencyRequest.delete({ where: { scope } });
      const result = await work(transactionClient(tx));
      await tx.idempotencyRequest.create({ data: { scope, requestHash, response: encryptField(JSON.stringify(result ?? null))!, expiresAt: new Date(+now + 86_400_000) } });
      // Bounded cleanup; no unbounded scan of response bodies.
      await tx.$executeRaw`DELETE FROM "IdempotencyRequest" WHERE "scope" IN (SELECT "scope" FROM "IdempotencyRequest" WHERE "expiresAt" <= ${now} ORDER BY "expiresAt" LIMIT 100)`;
      return result;
    }, { maxWait: 15_000, timeout: 60_000 });
  }
}
