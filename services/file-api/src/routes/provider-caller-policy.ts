import type { FileGrantSourceType } from '@swhi/system-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { sendError } from '../auth/session.js';
import type { FileApiConfig, FileInternalCallerId } from '../config/env.js';

const CALLER_ALLOWED_GRANT_SOURCES: Readonly<
  Record<FileInternalCallerId, ReadonlySet<FileGrantSourceType>>
> = {
  'system.message': new Set<FileGrantSourceType>(['message']),
  'production.management': new Set<FileGrantSourceType>(['submission', 'review', 'delivery']),
  platform: new Set<FileGrantSourceType>(['share', 'submission', 'review', 'delivery']),
};

export function verifyCallerGrantSourceAllowed(
  request: FastifyRequest,
  reply: FastifyReply,
  config: FileApiConfig,
  sourceType: FileGrantSourceType
): boolean {
  if ((config.callerCredentials ?? []).length === 0) return true;
  const caller = request.internalCallerId as FileInternalCallerId | undefined;
  if (!caller || !CALLER_ALLOWED_GRANT_SOURCES[caller]?.has(sourceType)) {
    sendError(
      reply,
      403,
      'FORBIDDEN_CALLER_SCOPE',
      `Caller "${caller ?? 'unknown'}" cannot manage grants with sourceType "${sourceType}"`,
      request.id
    );
    return false;
  }
  return true;
}

export function verifyCallerPrincipalSyncAllowed(
  request: FastifyRequest,
  reply: FastifyReply,
  config: FileApiConfig,
  body: {
    departments: readonly unknown[];
    users: readonly unknown[];
    memberships: ReadonlyArray<{ principalType: string }>;
  }
): boolean {
  if ((config.callerCredentials ?? []).length === 0) return true;
  const caller = request.internalCallerId as FileInternalCallerId | undefined;
  if (caller === 'system.message') {
    const valid =
      body.departments.length === 0 &&
      body.users.length === 0 &&
      body.memberships.every((m) => m.principalType === 'conversation');
    if (!valid) {
      sendError(
        reply,
        403,
        'FORBIDDEN_CALLER_SCOPE',
        'system.message may only synchronize conversation principal memberships',
        request.id
      );
      return false;
    }
    return true;
  }
  if (caller === 'production.management') {
    const valid =
      body.departments.length === 0 &&
      body.users.length === 0 &&
      body.memberships.every((m) => m.principalType.startsWith('project'));
    if (!valid) {
      sendError(
        reply,
        403,
        'FORBIDDEN_CALLER_SCOPE',
        'production.management may only synchronize project* principal memberships',
        request.id
      );
      return false;
    }
    return true;
  }
  return caller === 'platform';
}
