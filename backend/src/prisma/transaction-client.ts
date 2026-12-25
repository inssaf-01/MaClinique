import type { Prisma } from '@prisma/client';
import type { PrismaService } from './prisma.service';

/** Reuses an existing transaction; nested services must not commit independently. */
export function transactionClient(tx: Prisma.TransactionClient): PrismaService {
  return new Proxy(tx, {
    get(target, key) {
      if (key === '$transaction') return (work: ((client: Prisma.TransactionClient) => Promise<unknown>) | Promise<unknown>[]) =>
        typeof work === 'function' ? work(tx) : Promise.all(work);
      return Reflect.get(target, key);
    },
  }) as PrismaService;
}
