import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const KEY_BYTES = 32;
const IV_BYTES = 12;
const HKDF_SALT = Buffer.from('swhi-files-nas-credentials-v1', 'utf8');
const HKDF_INFO = Buffer.from('aes-256-gcm-secret-key', 'utf8');

export interface EncryptedSecret {
  ciphertext: string;
  iv: string;
  tag: string;
  keyVersion: number;
}

export function deriveNasEncryptionKey(masterSecret: string): Buffer {
  if (!masterSecret || masterSecret.length < 16) {
    throw new Error('NAS credential encryption secret must be at least 16 characters');
  }
  return Buffer.from(hkdfSync('sha256', Buffer.from(masterSecret, 'utf8'), HKDF_SALT, HKDF_INFO, KEY_BYTES));
}

export function buildCredentialAad(userId: string, locationId: string, username: string): Buffer {
  return Buffer.from(`v1:${userId}:${locationId}:${username}`, 'utf8');
}

export function encryptNasSecret(plaintext: string, key: Buffer, aad: Buffer): EncryptedSecret {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    ciphertext: encrypted.toString('base64'),
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    keyVersion: 1,
  };
}

export function decryptNasSecret(secret: EncryptedSecret, key: Buffer, aad: Buffer): string {
  const iv = Buffer.from(secret.iv, 'base64');
  const ciphertext = Buffer.from(secret.ciphertext, 'base64');
  const tag = Buffer.from(secret.tag, 'base64');
  if (iv.byteLength !== IV_BYTES || tag.byteLength !== 16) {
    throw new Error('Corrupted encrypted NAS credential envelope');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}
