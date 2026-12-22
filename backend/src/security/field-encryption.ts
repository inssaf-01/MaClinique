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
