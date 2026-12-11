import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from "node:crypto";

const currentOptions: ScryptOptions = { N: 2 ** 15, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const currentFormat = /^scrypt:v1:([a-f0-9]{32}):([a-f0-9]{128})$/;
const legacyFormat = /^([a-f0-9]{32}):([a-f0-9]{128})$/;

function deriveKey(password: string, salt: string, options: ScryptOptions = {}) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt, currentOptions);
  return `scrypt:v1:${salt}:${key.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const current = currentFormat.exec(stored);
  const match = current ?? legacyFormat.exec(stored);
  if (!match) return { valid: false, needsUpgrade: false };

  const [, salt, hash] = match;
  const actual = await deriveKey(password, salt, current ? currentOptions : undefined);
  const valid = timingSafeEqual(actual, Buffer.from(hash, "hex"));
  return { valid, needsUpgrade: valid && !current };
}
