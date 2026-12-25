import type { Prisma } from '@prisma/client';

export function archiveSnapshot(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value, (_key, item) => item instanceof Uint8Array ? { encoding: 'base64', data: Buffer.from(item).toString('base64') } : item));
}

export function restoreDocumentSnapshot(value: unknown) {
  const row = { ...(value as Record<string, any>) };
  if (row.content != null) {
    const bytes = row.content;
    if (bytes.encoding === 'base64') row.content = Buffer.from(bytes.data, 'base64');
    else if (bytes.type === 'Buffer' && Array.isArray(bytes.data)) row.content = Buffer.from(bytes.data);
    else if (bytes.$type === 'Bytes' && typeof bytes.value === 'string') row.content = Buffer.from(bytes.value, 'base64');
    else if (Array.isArray(bytes)) row.content = Buffer.from(bytes);
    else if (typeof bytes === 'object' && Object.keys(bytes).every(key => /^\d+$/.test(key))) row.content = Buffer.from(Object.keys(bytes).sort((a,b) => Number(a)-Number(b)).map(key => bytes[key]));
    else throw new Error('Format du fichier archivé non reconnu. Restauration annulée.');
  }
  return row;
}
