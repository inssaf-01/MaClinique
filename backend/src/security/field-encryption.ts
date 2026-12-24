import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "crypto";

const PREFIX = "enc:v1:";
const KEY_BYTES = 32;

function keyFromEnv(name: string): Buffer | undefined {
  const value = process.env[name]?.trim();
  if (!value) return undefined;
  const key = Buffer.from(value, "base64");
  if (key.length !== KEY_BYTES) throw new Error("Configuration de chiffrement invalide.");
  return key;
}

export function encryptField(value: string | null | undefined): string | null | undefined {
  if (value == null || value === "") return value;
  if (value.startsWith(PREFIX)) return value;
  const key = keyFromEnv("MACLINIQUE_DATA_KEY");
  if (!key) throw new Error("Service de protection des données indisponible.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${PREFIX}${iv.toString("base64url")}.${cipher.getAuthTag().toString("base64url")}.${ciphertext.toString("base64url")}`;
}

export function hashField(value: string | null | undefined): string | null {
  if (!value) return null;
  const key = keyFromEnv("MACLINIQUE_DATA_KEY");
  if (!key) throw new Error("Service de protection des données indisponible.");
  return createHmac("sha256", key).update(value.trim().toLowerCase()).digest("hex");
}

export function decryptField(value: string | null | undefined): string | null | undefined {
  if (value == null || value === "" || !value.startsWith(PREFIX)) return value;
  const [ivText, tagText, ciphertextText] = value.slice(PREFIX.length).split(".");
  const keys = [keyFromEnv("MACLINIQUE_DATA_KEY"), keyFromEnv("MACLINIQUE_DATA_KEY_OLD")].filter((key): key is Buffer => Boolean(key));
  if (!keys.length) throw new Error("Service de protection des données indisponible.");
  for (const key of keys) {
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
      decipher.setAuthTag(Buffer.from(tagText, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]).toString("utf8");
    } catch { /* Try the previous rotation key. */ }
  }
  throw new Error("Données médicales temporairement indisponibles.");
}

export function encryptBytes(value: Buffer): Buffer {
  const key = keyFromEnv("MACLINIQUE_DATA_KEY");
  if (!key) throw new Error("Service de protection des données indisponible.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  return Buffer.concat([Buffer.from("MACLINIQUE_FILE_V1"), iv, cipher.update(value), cipher.final(), cipher.getAuthTag()]);
}

export function decryptBytes(value: Buffer): Buffer {
  const marker = Buffer.from("MACLINIQUE_FILE_V1");
  if (!value.subarray(0, marker.length).equals(marker)) throw new Error("Fichier médical chiffré invalide.");
  const key = keyFromEnv("MACLINIQUE_DATA_KEY");
  if (!key) throw new Error("Service de protection des données indisponible.");
  const ivStart = marker.length;
  const iv = value.subarray(ivStart, ivStart + 12);
  const tag = value.subarray(value.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(value.subarray(ivStart + 12, value.length - 16)), decipher.final()]);
}
