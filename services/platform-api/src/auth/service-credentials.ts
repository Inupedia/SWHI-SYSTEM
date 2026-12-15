import type { FastifyRequest } from 'fastify';
import { z } from 'zod';
import { AppIdSchema, SafeOriginSchema } from '@swhi/system-contracts';
import { sha256Hex, timingSafeEqualHex } from './crypto.js';

const CredentialSchema = z.object({
  id: AppIdSchema,
  appId: AppIdSchema,
  audienceOrigin: SafeOriginSchema,
  secretHash: z.string().regex(/^[a-f0-9]{64}$/),
  allowEnterpriseUpstreamToken: z.boolean().optional().default(false),
}).strict();

export interface ServiceCredential {
  id: string;
  appId: string;
  audienceOrigin: string;
  secretHash: string;
  allowEnterpriseUpstreamToken?: boolean;
}
export type ServiceIdentity = Pick<
  ServiceCredential,
  'id' | 'appId' | 'audienceOrigin' | 'allowEnterpriseUpstreamToken'
>;
const CredentialListSchema = z.array(CredentialSchema);

export function loadServiceCredentials(
  raw: string,
  allowedAppOrigins: readonly string[]
): ReadonlyMap<string, ServiceCredential> {
  const credentials = new Map<string, ServiceCredential>();
  let parsed: ReturnType<typeof CredentialListSchema.safeParse>;
  try {
    parsed = CredentialListSchema.safeParse(JSON.parse(raw));
  } catch {
    throw new Error('INTERNAL_SERVICE_CREDENTIALS must be a JSON array');
  }
  if (!parsed.success) throw new Error('Invalid INTERNAL_SERVICE_CREDENTIALS entry');

  const hashes = new Set<string>();
  for (const credential of parsed.data) {
    if (credentials.has(credential.id) || hashes.has(credential.secretHash)) {
      throw new Error('INTERNAL_SERVICE_CREDENTIALS requires unique IDs and secret hashes');
    }
    if (!allowedAppOrigins.includes(credential.audienceOrigin)) {
      throw new Error('Service credential origin must be included in ALLOWED_APP_ORIGINS');
    }
    credentials.set(credential.id, credential);
    hashes.add(credential.secretHash);
  }
  return credentials;
}

export function authenticateService(
  request: FastifyRequest,
  credentials: ReadonlyMap<string, ServiceCredential>
): ServiceIdentity | null {
  const id = request.headers['x-swhi-service-id'];
  const secret = request.headers['x-swhi-service-secret'];
  if (request.headers.origin !== undefined || typeof id !== 'string' || typeof secret !== 'string') {
    return null;
  }
  const credential = credentials.get(id);
  if (!credential || !/^[A-Za-z0-9_-]{32,128}$/.test(secret)) return null;
  return timingSafeEqualHex(sha256Hex(secret), credential.secretHash) ? credential : null;
}
