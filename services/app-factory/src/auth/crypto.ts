import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function hmacSha256Base64Url(secret: string, value: string): string {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  try {
    return timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
  } catch {
    return false;
  }
}

export function verifyServiceToken(
  provided: string | undefined,
  expectedSecretHash: string
): boolean {
  if (!provided || !/^[A-Za-z0-9_-]{24,256}$/.test(provided)) return false;
  return timingSafeEqualString(sha256Hex(provided), expectedSecretHash);
}
