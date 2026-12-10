import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import {
  GatewayTicketPayloadSchema,
  type GatewayTicketPayload,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import { hmacSha256Base64Url, sha256Hex, timingSafeEqualString } from '../auth/crypto.js';

export interface CreateGatewayTicketInput {
  mode: 'release' | 'preview';
  appId: string;
  origin: string;
  version: string;
  userId: string;
  ttlMs?: number;
}

export async function createGatewayTicket(
  pool: Pool,
  config: AppFactoryConfig,
  input: CreateGatewayTicketInput
): Promise<{ token: string; expiresAt: string }> {
  const expiresAt = new Date(Date.now() + (input.ttlMs ?? 15 * 60_000));
  const payload: GatewayTicketPayload = {
    v: 1,
    mode: input.mode,
    appId: input.appId,
    origin: input.origin,
    version: input.version,
    userId: input.userId,
    exp: expiresAt.getTime(),
    nonce: randomUUID().replace(/-/g, ''),
  };
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = hmacSha256Base64Url(config.gatewayTicketSecret, body);
  const token = `${body}.${signature}`;
  await pool.query(
    `INSERT INTO factory_gateway_tickets (
       id, ticket_hash, app_id, origin, user_id, mode, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      randomUUID(),
      sha256Hex(token),
      payload.appId,
      payload.origin,
      payload.userId,
      payload.mode,
      expiresAt,
    ]
  );
  return { token, expiresAt: expiresAt.toISOString() };
}

export function decodeAndVerifyGatewayTicket(
  config: AppFactoryConfig,
  token: string
): GatewayTicketPayload | null {
  const separator = token.indexOf('.');
  if (separator <= 0) return null;
  const body = token.slice(0, separator);
  const signature = token.slice(separator + 1);
  const expected = hmacSha256Base64Url(config.gatewayTicketSecret, body);
  if (!timingSafeEqualString(signature, expected)) return null;
  try {
    const raw = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    const parsed = GatewayTicketPayloadSchema.safeParse(raw);
    if (!parsed.success || parsed.data.exp <= Date.now()) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

export async function redeemGatewayTicket(
  pool: Pool,
  config: AppFactoryConfig,
  token: string,
  expected: { appId: string; origin: string }
): Promise<GatewayTicketPayload | null> {
  const payload = decodeAndVerifyGatewayTicket(config, token);
  if (!payload) return null;
  if (payload.appId !== expected.appId || payload.origin !== expected.origin) return null;
  const result = await pool.query<{ id: string }>(
    `UPDATE factory_gateway_tickets SET used_at = now()
     WHERE ticket_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING id`,
    [sha256Hex(token)]
  );
  return result.rowCount ? payload : null;
}
