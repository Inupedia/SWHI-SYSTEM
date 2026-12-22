import type { FileRef, PinnedFileRef } from '@swhi/system-contracts';
import type { Pool, PoolClient } from 'pg';
import type { MessageApiConfig } from '../config/env.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

export interface ConversationMemberVisibilityRecord {
  userId: string;
  visibleFromSeq: number;
  active: boolean;
}

export async function syncConversationMembersToFileApi(
  config: MessageApiConfig,
  conversationId: string,
  records: readonly ConversationMemberVisibilityRecord[]
): Promise<boolean> {
  if (!config.fileApi || records.length === 0) return false;
  try {
    const res = await fetch(`${config.fileApi.internalUrl}/api/v1/internal/principals/sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.fileApi.providerToken}`,
      },
      body: JSON.stringify({
        memberships: records.map((r) => ({
          principalType: 'conversation',
          principalId: conversationId,
          userId: r.userId,
          visibleFromSeq: r.visibleFromSeq,
          active: r.active,
        })),
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function authorizeAndGrantMessageAttachments(params: {
  db: Queryable;
  config: MessageApiConfig;
  actor: { userId: string; login: string; roles?: readonly string[] };
  conversationId: string;
  projectId: string | null;
  messageId: string;
  messageSeq: number;
  attachments: readonly FileRef[];
}): Promise<
  | { ok: true; pinnedAttachments: FileRef[] }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const { db, config, actor, conversationId, projectId, messageId, messageSeq, attachments } =
    params;
  if (!config.fileApi || attachments.length === 0) {
    return { ok: true, pinnedAttachments: [...attachments] };
  }

  const membersRes = await db.query<{ user_id: string; visible_from_seq: string | number | null }>(
    `SELECT user_id, visible_from_seq FROM msg_conversation_members WHERE conversation_id = $1`,
    [conversationId]
  );
  const members = membersRes.rows.map((r) => ({
    userId: r.user_id,
    visibleFromSeq: Number(r.visible_from_seq ?? 0),
  }));

  let res: Response;
  try {
    res = await fetch(`${config.fileApi.internalUrl}/api/v1/internal/grants/message`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.fileApi.providerToken}`,
      },
      body: JSON.stringify({
        actorUserId: actor.userId,
        actorLogin: actor.login,
        ...(actor.roles ? { actorRoles: [...actor.roles] } : {}),
        conversationId,
        projectId,
        messageId,
        messageSeq,
        members,
        attachments,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return {
      ok: false,
      statusCode: 503,
      code: 'FILE_SERVICE_UNAVAILABLE',
      message: '文件权限服务暂不可用，附件授权失败',
    };
  }

  const rawText = await res.text();
  interface InternalMessageGrantResponse {
    pinnedAttachments?: PinnedFileRef[];
    error?: { code?: string; message?: string };
  }
  let parsed: InternalMessageGrantResponse | null = null;
  try {
    parsed = rawText ? (JSON.parse(rawText) as InternalMessageGrantResponse) : null;
  } catch {
    parsed = null;
  }

  if (!res.ok) {
    return {
      ok: false,
      statusCode: res.status === 404 ? 404 : res.status === 400 ? 400 : 403,
      code: parsed?.error?.code ?? 'ATTACHMENT_ACCESS_DENIED',
      message: parsed?.error?.message ?? '无权发送该文件附件或违反外发约束',
    };
  }

  return {
    ok: true,
    pinnedAttachments: parsed?.pinnedAttachments ?? [...attachments],
  };
}

export async function revokeMessageAttachmentGrants(
  config: MessageApiConfig,
  actorUserId: string,
  messageId: string
): Promise<boolean> {
  if (!config.fileApi) return false;
  try {
    const res = await fetch(`${config.fileApi.internalUrl}/api/v1/internal/grants/revoke-by-source`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.fileApi.providerToken}`,
      },
      body: JSON.stringify({
        actorUserId,
        sourceType: 'message',
        sourceId: messageId,
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function resolveNextJoinVisibleSeq(
  db: Queryable,
  conversationId: string
): Promise<number> {
  const res = await db.query<{ next_seq: string | number }>(
    `SELECT (
       GREATEST(
         COALESCE(c.last_message_seq, 0),
         COALESCE((SELECT MAX(m.seq) FROM msg_messages m WHERE m.conversation_id = c.id), 0)
       ) + 1
     )::text AS next_seq
     FROM msg_conversations c
     WHERE c.id = $1`,
    [conversationId]
  );
  const val = Number(res.rows[0]?.next_seq ?? 1);
  return Number.isFinite(val) && val >= 0 ? val : 1;
}
