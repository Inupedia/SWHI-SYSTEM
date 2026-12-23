import { randomUUID } from 'node:crypto';
import type {
  BusinessResourceRef,
  FileAccessTier,
  FileRef,
  MessageCard,
  MessageForwardOrigin,
  MessageSegment,
  PinnedFileRef,
} from '@swhi/system-contracts';
import type { Pool, PoolClient } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageRow } from './message-helpers.js';

type Queryable = Pick<Pool | PoolClient, 'query'>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ConversationMemberVisibilityRecord {
  userId: string;
  visibleFromSeq: number;
  visibleUntilSeq?: number | null;
  active: boolean;
}

export function isFileBackedResourceRef(ref: BusinessResourceRef): boolean {
  if (!UUID_RE.test(ref.id)) return false;
  if (ref.type === 'file' || ref.type === 'drawing') return true;
  if (ref.type === 'submission' && ref.provider !== 'production.management') return true;
  return false;
}

function fileRefLookupKey(ref: FileRef): string {
  return ref.revision.mode === 'pinned'
    ? `${ref.resourceId}:${ref.revision.versionId}`
    : `${ref.resourceId}:latest`;
}

function businessFileRefToFileRef(ref: BusinessResourceRef): FileRef {
  return ref.versionId && UUID_RE.test(ref.versionId)
    ? { v: 1, resourceId: ref.id, revision: { mode: 'pinned', versionId: ref.versionId } }
    : { v: 1, resourceId: ref.id, revision: { mode: 'latest' } };
}

export function collectMessageFileRefs(input: {
  attachments?: readonly FileRef[];
  segments?: readonly MessageSegment[] | null;
  mentions?: readonly BusinessResourceRef[];
  card?: MessageCard | null;
}): FileRef[] {
  const byKey = new Map<string, FileRef>();
  const addRef = (ref: FileRef) => {
    const key = fileRefLookupKey(ref);
    if (!byKey.has(key)) byKey.set(key, ref);
  };

  for (const att of input.attachments ?? []) addRef(att);
  for (const seg of input.segments ?? []) {
    if (seg.kind === 'resource' && isFileBackedResourceRef(seg.resource)) {
      addRef(businessFileRefToFileRef(seg.resource));
    }
  }
  for (const m of input.mentions ?? []) {
    if (isFileBackedResourceRef(m)) {
      addRef(businessFileRefToFileRef(m));
    }
  }
  if (input.card) {
    if (input.card.resourceRef && isFileBackedResourceRef(input.card.resourceRef)) {
      addRef(businessFileRefToFileRef(input.card.resourceRef));
    }
    for (const action of input.card.actions ?? []) {
      if (action.fileRef) addRef(action.fileRef);
    }
  }
  return Array.from(byKey.values());
}

export function hasMessageFileRefs(input: {
  attachments?: readonly FileRef[];
  segments?: readonly MessageSegment[] | null;
  mentions?: readonly BusinessResourceRef[];
  card?: MessageCard | null;
}): boolean {
  return collectMessageFileRefs(input).length > 0;
}

function applyPinnedVersions(
  input: {
    attachments?: readonly FileRef[];
    segments?: readonly MessageSegment[] | null;
    mentions?: readonly BusinessResourceRef[];
    card?: MessageCard | null;
  },
  pinnedByKey: ReadonlyMap<string, string>
): {
  attachments: FileRef[];
  segments: MessageSegment[] | null;
  mentions: BusinessResourceRef[];
  card: MessageCard | null;
} {
  const pinFileRef = (ref: FileRef): FileRef => {
    const versionId = pinnedByKey.get(fileRefLookupKey(ref));
    return versionId
      ? { v: 1, resourceId: ref.resourceId, revision: { mode: 'pinned', versionId } }
      : ref;
  };
  const pinBusinessRef = (ref: BusinessResourceRef): BusinessResourceRef => {
    if (!isFileBackedResourceRef(ref)) return ref;
    const versionId = pinnedByKey.get(fileRefLookupKey(businessFileRefToFileRef(ref)));
    return versionId ? { ...ref, versionId } : ref;
  };

  const attachments = (input.attachments ?? []).map(pinFileRef);
  const segments = input.segments
    ? input.segments.map((seg) =>
        seg.kind === 'resource' ? { ...seg, resource: pinBusinessRef(seg.resource) } : seg
      )
    : null;
  const mentions = (input.mentions ?? []).map(pinBusinessRef);
  const card = input.card
    ? {
        ...input.card,
        ...(input.card.resourceRef ? { resourceRef: pinBusinessRef(input.card.resourceRef) } : {}),
        ...(input.card.actions
          ? {
              actions: input.card.actions.map((act) =>
                act.fileRef ? { ...act, fileRef: pinFileRef(act.fileRef) } : act
              ),
            }
          : {}),
      }
    : null;

  return { attachments, segments, mentions, card };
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
          ...(r.visibleUntilSeq !== undefined ? { visibleUntilSeq: r.visibleUntilSeq } : {}),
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

/**
 * Single unified authorization gate for ALL message paths that persist file references
 * (`attachments`, inline `segments` / `mentions`, and workflow `card` fileRefs).
 * Fails closed when `config.fileApi` is missing or file-api rejects the grant.
 */
export async function bindMessageFileRefs(params: {
  db: Queryable;
  config: MessageApiConfig;
  actor: { userId: string; login?: string; displayName?: string; roles?: readonly string[] };
  conversationId: string;
  conversationTitle?: string | null;
  conversationKind?: string | null;
  projectId: string | null;
  messageId: string;
  messageSeq: number;
  attachments?: readonly FileRef[];
  segments?: readonly MessageSegment[] | null;
  mentions?: readonly BusinessResourceRef[];
  card?: MessageCard | null;
  accessTier?: FileAccessTier;
  expiresAt?: string | null;
}): Promise<
  | {
      ok: true;
      hasFileRefs: boolean;
      attachments: FileRef[];
      segments: MessageSegment[] | null;
      mentions: BusinessResourceRef[];
      card: MessageCard | null;
    }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const {
    db,
    config,
    actor,
    conversationId,
    conversationTitle,
    conversationKind,
    projectId,
    messageId,
    messageSeq,
    attachments = [],
    segments = null,
    mentions = [],
    card = null,
    accessTier,
    expiresAt,
  } = params;

  const collected = collectMessageFileRefs({ attachments, segments, mentions, card });
  if (collected.length === 0) {
    return {
      ok: true,
      hasFileRefs: false,
      attachments: [...attachments],
      segments: segments ? [...segments] : null,
      mentions: [...mentions],
      card,
    };
  }

  if (!config.fileApi) {
    return {
      ok: false,
      statusCode: 503,
      code: 'FILE_SERVICE_NOT_CONFIGURED',
      message: '文件权限服务未配置（缺少 FILE_API_PROVIDER_TOKEN），无法发送文件附件或文件引用',
    };
  }

  const membersRes = await db.query<{ user_id: string; visible_from_seq: string | number | null }>(
    `SELECT user_id, visible_from_seq FROM msg_conversation_members WHERE conversation_id = $1`,
    [conversationId]
  );
  const members = membersRes.rows.map((r) => ({
    userId: r.user_id,
    visibleFromSeq: Number(r.visible_from_seq ?? 0),
  }));

  let resolvedConvTitle = conversationTitle?.trim() || null;
  let resolvedConvKind = conversationKind?.trim() || null;
  if (!resolvedConvTitle || !resolvedConvKind) {
    try {
      const convMeta = await db.query<{ kind?: string; title?: string }>(
        `SELECT kind, title FROM msg_conversations WHERE id = $1`,
        [conversationId]
      );
      if (convMeta.rows[0]) {
        if (!resolvedConvTitle && convMeta.rows[0].title?.trim()) {
          resolvedConvTitle = convMeta.rows[0].title.trim();
        }
        if (!resolvedConvKind && convMeta.rows[0].kind?.trim()) {
          resolvedConvKind = convMeta.rows[0].kind.trim();
        }
      }
    } catch {
      // Optional metadata enrichment — never fail message sending if unavailable
    }
  }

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
        ...(actor.login?.trim() ? { actorLogin: actor.login.trim() } : {}),
        ...(actor.displayName?.trim() ? { actorDisplayName: actor.displayName.trim() } : {}),
        ...(actor.roles ? { actorRoles: [...actor.roles] } : {}),
        conversationId,
        ...(resolvedConvTitle ? { conversationTitle: resolvedConvTitle } : {}),
        ...(resolvedConvKind ? { conversationKind: resolvedConvKind } : {}),
        projectId,
        messageId,
        messageSeq,
        ...(accessTier ? { accessTier } : {}),
        ...(expiresAt ? { expiresAt } : {}),
        members,
        attachments: collected,
      }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    return {
      ok: false,
      statusCode: 503,
      code: 'FILE_SERVICE_UNAVAILABLE',
      message: '文件权限服务暂不可用，附件或引用授权失败',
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
      message: parsed?.error?.message ?? '无权发送该文件或违反外发约束',
    };
  }

  const pinnedList = parsed?.pinnedAttachments ?? [];
  const pinnedByKey = new Map<string, string>();
  for (let i = 0; i < collected.length; i += 1) {
    const reqRef = collected[i]!;
    const pinned =
      pinnedList[i]?.resourceId === reqRef.resourceId
        ? pinnedList[i]
        : pinnedList.find((p) => p.resourceId === reqRef.resourceId);
    if (pinned?.revision.mode === 'pinned') {
      pinnedByKey.set(fileRefLookupKey(reqRef), pinned.revision.versionId);
    }
  }

  const applied = applyPinnedVersions({ attachments, segments, mentions, card }, pinnedByKey);
  return {
    ok: true,
    hasFileRefs: true,
    ...applied,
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

export async function resolveCurrentMaxSeq(
  db: Queryable,
  conversationId: string
): Promise<number> {
  const res = await db.query<{ max_seq: string | number }>(
    `SELECT GREATEST(
       COALESCE(c.last_message_seq, 0),
       COALESCE((SELECT MAX(m.seq) FROM msg_messages m WHERE m.conversation_id = c.id), 0)
     )::text AS max_seq
     FROM msg_conversations c
     WHERE c.id = $1`,
    [conversationId]
  );
  const val = Number(res.rows[0]?.max_seq ?? 0);
  return Number.isFinite(val) && val >= 0 ? val : 0;
}

export async function resolveNextJoinVisibleSeq(
  db: Queryable,
  conversationId: string
): Promise<number> {
  return (await resolveCurrentMaxSeq(db, conversationId)) + 1;
}

export async function insertForwardedMessageWithGrants(params: {
  db: Queryable;
  config: MessageApiConfig;
  actor: { userId: string; login: string; displayName: string; roles?: readonly string[] };
  targetConversationId: string;
  targetProjectId: string | null;
  body: string;
  safeSegments: MessageSegment[] | null;
  safeMentions: BusinessResourceRef[];
  attachments: readonly FileRef[];
  card: MessageCard | null;
  origin: MessageForwardOrigin;
  accessTier?: FileAccessTier;
  expiresAt?: string | null;
}): Promise<
  | { ok: true; row: MessageRow; mentions: BusinessResourceRef[] }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const {
    db,
    config,
    actor,
    targetConversationId,
    targetProjectId,
    body,
    safeSegments,
    safeMentions,
    attachments,
    card,
    origin,
    accessTier,
    expiresAt,
  } = params;

  if (hasMessageFileRefs({ attachments, segments: safeSegments, mentions: safeMentions, card })) {
    const allocatedId = randomUUID();
    const seqRes = await db.query<{ seq: string | number }>(
      `SELECT nextval(pg_get_serial_sequence('msg_messages', 'seq'))::text AS seq`
    );
    const allocatedSeq = Number(seqRes.rows[0]?.seq ?? 1);
    const bound = await bindMessageFileRefs({
      db,
      config,
      actor,
      conversationId: targetConversationId,
      projectId: targetProjectId,
      messageId: allocatedId,
      messageSeq: allocatedSeq,
      attachments,
      segments: safeSegments,
      mentions: safeMentions,
      card,
      accessTier,
      expiresAt,
    });
    if (!bound.ok) return bound;
    try {
      const ins = await db.query<MessageRow>(
        `INSERT INTO msg_messages
           (id, seq, conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, card, forwarded_from, sender_kind, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb, 'user', 'complete')
         RETURNING *`,
        [
          allocatedId,
          allocatedSeq,
          targetConversationId,
          actor.userId,
          actor.displayName,
          body,
          bound.segments ? JSON.stringify(bound.segments) : null,
          JSON.stringify(bound.mentions),
          JSON.stringify(bound.attachments),
          bound.card ? JSON.stringify(bound.card) : null,
          JSON.stringify(origin),
        ]
      );
      return { ok: true, row: ins.rows[0]!, mentions: bound.mentions };
    } catch (err) {
      await revokeMessageAttachmentGrants(config, actor.userId, allocatedId);
      throw err;
    }
  }

  const ins = await db.query<MessageRow>(
    `INSERT INTO msg_messages
       (conversation_id, sender_user_id, sender_display_name, body, segments, mentions, attachments, card, forwarded_from, sender_kind, status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, 'user', 'complete')
     RETURNING *`,
    [
      targetConversationId,
      actor.userId,
      actor.displayName,
      body,
      safeSegments ? JSON.stringify(safeSegments) : null,
      JSON.stringify(safeMentions),
      JSON.stringify(attachments),
      card ? JSON.stringify(card) : null,
      JSON.stringify(origin),
    ]
  );
  return { ok: true, row: ins.rows[0]!, mentions: safeMentions };
}
