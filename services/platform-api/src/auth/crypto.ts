import crypto from 'node:crypto';
import argon2 from 'argon2';

// OWASP minimum Argon2id recommendation (plan.md §9.4)
const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 19_456, // 19 MiB
  timeCost: 2,
  parallelism: 1,
};

let dummyHashPromise: Promise<string> | null = null;

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

export async function verifyDummyPassword(password: string): Promise<void> {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword('swhi-dummy-timing-equalization-password');
  }
  const dummyHash = await dummyHashPromise;
  await verifyPassword(dummyHash, password);
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

const UPSTREAM_TOKEN_ENVELOPE_VERSION = 'v1';

function deriveUpstreamTokenKey(secret: string): Buffer {
  return crypto
    .createHmac('sha256', secret)
    .update('swhi:enterprise-upstream-token:v1')
    .digest();
}

export function encryptUpstreamToken(secret: string, plaintext: string): string {
  const key = deriveUpstreamTokenKey(secret);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    UPSTREAM_TOKEN_ENVELOPE_VERSION,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join('.');
}

export function decryptUpstreamToken(secret: string, encoded: string): string | null {
  const parts = encoded.split('.');
  if (parts.length !== 4 || parts[0] !== UPSTREAM_TOKEN_ENVELOPE_VERSION) return null;
  try {
    const key = deriveUpstreamTokenKey(secret);
    const iv = Buffer.from(parts[1]!, 'base64url');
    const tag = Buffer.from(parts[2]!, 'base64url');
    const ciphertext = Buffer.from(parts[3]!, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) return null;
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
