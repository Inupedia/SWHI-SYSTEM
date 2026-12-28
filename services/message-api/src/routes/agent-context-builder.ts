import {
  AiToolRichOutputSchema,
  BusinessResourceRefSchema,
  FileRefSchema,
  type AiActiveWorkspaceContext,
  type AiAudienceScope,
  type AiChatMessage,
  type AiToolRichOutput,
  type MessageItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';

interface HistoryMessageRow {
  id: string;
  seq?: number | string | null;
  sender_kind: string | null;
  sender_display_name?: string | null;
  body: string;
  attachments?: unknown;
  mentions?: unknown;
  metadata?: Record<string, unknown> | null;
  reply_to_message_id?: string | null;
}

interface MemberVisibilityRow {
  user_id?: string | null;
  visible_from_seq?: number | string | null;
}

function describePlanStateLabel(
  rawMetadata: Record<string, unknown> | null | undefined,
  planToken: string | undefined
): string {
  if (!planToken) return '待用户确认';
  const planStates =
    rawMetadata?.planStates && typeof rawMetadata.planStates === 'object'
      ? (rawMetadata.planStates as Record<string, { status?: string; summary?: string }>)
      : null;
  const entry = planStates?.[planToken];
  if (entry?.status === 'succeeded') return '执行成功';
  if (entry?.status === 'partially_succeeded') {
    return entry.summary ? `部分成功（${entry.summary}）` : '部分成功';
  }
  if (entry?.status === 'failed') {
    return entry.summary ? `执行失败（${entry.summary}）` : '执行失败';
  }
  if (entry?.status === 'unverified') return '结果待核实';
  if (entry?.status === 'executing') return '执行中';
  if (
    Array.isArray(rawMetadata?.committedPlanTokens) &&
    rawMetadata.committedPlanTokens.includes(planToken)
  ) {
    return '执行成功';
  }
  return '待用户确认';
}

function summarizePersistedOutputs(
  rawMetadata: Record<string, unknown> | null | undefined
): string {
  const rawOutputs = Array.isArray(rawMetadata?.toolOutputs) ? rawMetadata.toolOutputs : [];
  if (rawOutputs.length === 0) return '';
  const parsedOutputs: AiToolRichOutput[] = [];
  for (const raw of rawOutputs) {
    const parsed = AiToolRichOutputSchema.safeParse(raw);
    if (parsed.success) parsedOutputs.push(parsed.data);
  }
  const lines: string[] = [];
  for (const out of parsedOutputs) {
    if (out.renderer === 'file-list' && out.items.length > 0) {
      lines.push(`文件列表「${out.title}」：`);
      out.items.slice(0, 15).forEach((item, idx) => {
        lines.push(
          `  #${idx + 1} [${item.kind}] nodeId=${item.nodeId} | name=${item.name} | locationId=${item.locationId}`
        );
      });
    } else if (out.renderer === 'resource-list' && out.items.length > 0) {
      lines.push(`资源列表「${out.title}」：`);
      out.items.slice(0, 15).forEach((item, idx) => {
        lines.push(
          `  #${idx + 1} [${item.appId}] id=${item.id} | title=${item.title}${item.route ? ` | route=${item.route}` : ''}`
        );
      });
    } else if (out.renderer === 'mutation-plan') {
      const statusLabel = describePlanStateLabel(rawMetadata, out.planToken);
      lines.push(`变更方案「${out.title}」(${out.toolId}, 状态=${statusLabel}): ${out.summary}`);
    }
  }
  return lines.join('\n').slice(0, 3600);
}

function formatMessageAttachmentsAndRefs(
  row: Pick<HistoryMessageRow, 'attachments' | 'mentions' | 'reply_to_message_id'>,
  byId: ReadonlyMap<string, HistoryMessageRow>
): string {
  const parts: string[] = [];
  if (row.reply_to_message_id) {
    const quoted = byId.get(row.reply_to_message_id);
    if (quoted) {
      const snippet = quoted.body.replace(/\s+/g, ' ').trim().slice(0, 180);
      if (snippet) {
        parts.push(`[回复引用 ${quoted.sender_display_name ?? '成员'}]: ${snippet}`);
      }
    }
  }
  if (Array.isArray(row.attachments) && row.attachments.length > 0) {
    const fileNotes: string[] = [];
    for (const raw of row.attachments) {
      const parsed = FileRefSchema.safeParse(raw);
      if (parsed.success) {
        const rev = parsed.data.revision;
        fileNotes.push(
          rev.mode === 'pinned'
            ? `nodeId=${parsed.data.resourceId} (指定版本 versionId=${rev.versionId})`
            : `nodeId=${parsed.data.resourceId} (最新版本)`
        );
      }
    }
    if (fileNotes.length > 0) {
      parts.push(`[附带文件引用 (${fileNotes.length} 项)]: ${fileNotes.join(', ')}`);
    }
  }
  if (Array.isArray(row.mentions) && row.mentions.length > 0) {
    const resourceNotes: string[] = [];
    for (const raw of row.mentions) {
      const parsed = BusinessResourceRefSchema.safeParse(raw);
      if (parsed.success && parsed.data.type !== 'user' && parsed.data.type !== 'agent') {
        resourceNotes.push(
          `${parsed.data.type}:${parsed.data.id}${parsed.data.label ? `(${parsed.data.label})` : ''}`
        );
      }
    }
    if (resourceNotes.length > 0) {
      parts.push(`[引用业务资源]: ${resourceNotes.join(', ')}`);
    }
  }
  return parts.join('\n');
}

export async function queryConversationHumanAudienceState(
  pool: Pool,
  conversationId: string,
  fallbackActorMinSeq: number
): Promise<{ memberUserIds: string[]; maxVisibleFromSeq: number }> {
  const membersRes = await pool.query<MemberVisibilityRow>(
    `SELECT user_id::text AS user_id, COALESCE(visible_from_seq, 0)::bigint AS visible_from_seq
     FROM msg_conversation_members
     WHERE conversation_id = $1 AND COALESCE(member_kind, 'user') = 'user'`,
    [conversationId]
  );

  let maxVisibleFromSeq = Math.max(0, fallbackActorMinSeq);
  const memberSet = new Set<string>();
  for (const row of membersRes.rows) {
    if (typeof row.user_id === 'string' && row.user_id.length > 0) {
      memberSet.add(row.user_id);
    }
    const seq = Math.max(0, Number(row.visible_from_seq ?? 0) || 0);
    if (seq > maxVisibleFromSeq) {
      maxVisibleFromSeq = seq;
    }
  }
  return {
    memberUserIds: Array.from(memberSet),
    maxVisibleFromSeq,
  };
}

export async function hasSharedConversationAudienceChanged(params: {
  pool: Pool;
  conversationId: string;
  snapshotMemberIds: readonly string[];
  effectiveMinSeq: number;
}): Promise<boolean> {
  const current = await queryConversationHumanAudienceState(
    params.pool,
    params.conversationId,
    params.effectiveMinSeq
  );
  if (current.maxVisibleFromSeq > params.effectiveMinSeq) {
    return true;
  }
  if (params.snapshotMemberIds.length > 0 || current.memberUserIds.length > 0) {
    const originalSet = new Set(params.snapshotMemberIds);
    for (const uid of current.memberUserIds) {
      if (!originalSet.has(uid)) {
        return true;
      }
    }
  }
  return false;
}

export async function buildConversationAgentExecutionContext(params: {
  pool: Pool;
  conversationId: string;
  conversationKind: 'direct' | 'group' | 'project' | 'department';
  conversationTitle: string;
  projectId: string | null;
  isDirectAgentChat: boolean;
  visibleFromSeq: number;
  triggerMessage: MessageItem;
  extractedPrompt: string;
  explicitActiveContext?: AiActiveWorkspaceContext | null;
}): Promise<{
  chatMessages: AiChatMessage[];
  activeContext: AiActiveWorkspaceContext | null;
  audienceScope: AiAudienceScope;
  snapshotMemberIds: string[];
  effectiveMinSeq: number;
  audienceInvalidatedBeforeStart?: boolean;
}> {
  const {
    pool,
    conversationId,
    conversationKind,
    conversationTitle,
    projectId,
    isDirectAgentChat,
    visibleFromSeq,
    triggerMessage,
    extractedPrompt,
    explicitActiveContext,
  } = params;

  const audienceState = isDirectAgentChat
    ? { memberUserIds: [] as string[], maxVisibleFromSeq: Math.max(0, visibleFromSeq) }
    : await queryConversationHumanAudienceState(pool, conversationId, visibleFromSeq);

  const effectiveMinSeq = audienceState.maxVisibleFromSeq;
  const audienceScope: AiAudienceScope = isDirectAgentChat
    ? { mode: 'private', conversationKind: 'direct' }
    : {
        mode: 'shared',
        conversationKind,
        projectId,
        memberUserIds: audienceState.memberUserIds,
      };

  // If a new member joined immediately after `triggerMessage.seq` (so `effectiveMinSeq > triggerMessage.seq`),
  // the trigger message itself is outside the current audience's visible window — abort before calling the LLM!
  if (!isDirectAgentChat && triggerMessage.seq < effectiveMinSeq) {
    return {
      chatMessages: [],
      activeContext: null,
      audienceScope,
      snapshotMemberIds: audienceState.memberUserIds,
      effectiveMinSeq,
      audienceInvalidatedBeforeStart: true,
    };
  }

  const effectiveMaxSeq = Math.max(effectiveMinSeq, triggerMessage.seq);

  const historyRes = await pool.query<HistoryMessageRow>(
    `SELECT id, seq, sender_kind, sender_display_name, body, attachments, mentions, metadata, reply_to_message_id
     FROM msg_messages
     WHERE conversation_id = $1
       AND seq >= $2
       AND seq <= $3
       AND recalled_at IS NULL
       AND COALESCE(status, 'complete') = 'complete'
       AND COALESCE(sender_kind, 'user') IN ('user', 'agent')
     ORDER BY seq DESC
     LIMIT 14`,
    [conversationId, effectiveMinSeq, effectiveMaxSeq]
  );

  const boundedRows = historyRes.rows.filter((r) => {
    if (r.seq === undefined || r.seq === null) return true;
    const seqNum = Number(r.seq);
    return !Number.isFinite(seqNum) || (seqNum >= effectiveMinSeq && seqNum <= effectiveMaxSeq);
  });
  const ordered = [...boundedRows].reverse();
  const byId = new Map(ordered.map((r) => [r.id, r]));

  const collectValidAttachments = (rawList: unknown) => {
    if (!Array.isArray(rawList)) return [];
    const out = [];
    for (const raw of rawList) {
      const parsed = FileRefSchema.safeParse(raw);
      if (parsed.success) out.push(parsed.data);
    }
    return out;
  };

  const pinnedByResource = new Map<string, string>();
  const historyAttachments = [];
  for (const row of ordered) {
    for (const att of collectValidAttachments(row.attachments)) {
      historyAttachments.push(att);
      if (att.revision.mode === 'pinned') {
        pinnedByResource.set(att.resourceId, att.revision.versionId);
      }
    }
  }
  const directTriggerAttachments = collectValidAttachments(triggerMessage.attachments);
  for (const att of directTriggerAttachments) {
    if (att.revision.mode === 'pinned') {
      pinnedByResource.set(att.resourceId, att.revision.versionId);
    }
  }
  const quotedRow = triggerMessage.replyToMessageId
    ? byId.get(triggerMessage.replyToMessageId)
    : undefined;
  const quotedAttachments = quotedRow ? collectValidAttachments(quotedRow.attachments) : [];
  const effectiveAttachments =
    directTriggerAttachments.length > 0
      ? directTriggerAttachments
      : quotedAttachments.length > 0
        ? quotedAttachments
        : historyAttachments.slice(-4);

  let activeContext: AiActiveWorkspaceContext | null = null;
  if (isDirectAgentChat && explicitActiveContext) {
    activeContext = explicitActiveContext;
  } else if (
    effectiveAttachments.length > 0 &&
    (directTriggerAttachments.length > 0 ||
      quotedAttachments.length > 0 ||
      !projectId ||
      pinnedByResource.size > 0)
  ) {
    const ids = [...new Set(effectiveAttachments.map((a) => a.resourceId))];
    const pinnedPairs = Array.from(pinnedByResource.entries()).map(([rid, vid]) => `${rid}:${vid}`);
    const firstAtt = effectiveAttachments[0]!;
    const firstPinnedVid =
      firstAtt.revision.mode === 'pinned'
        ? firstAtt.revision.versionId
        : pinnedByResource.get(firstAtt.resourceId);
    const pinnedMapStr = pinnedPairs.join(',').slice(0, 155);
    const structuredPinnedFiles = Array.from(pinnedByResource.entries()).map(
      ([resourceId, versionId]) => ({
        v: 1 as const,
        resourceId,
        revision: { mode: 'pinned' as const, versionId },
      })
    );
    activeContext = {
      appId: 'files.workspace',
      ...(structuredPinnedFiles.length > 0 ? { pinnedFiles: structuredPinnedFiles } : {}),
      context: {
        type: 'files.selection',
        id: ids[0]!,
        label: `消息附件（共 ${ids.length} 项）`,
        selectionIds: ids,
        attributes: {
          selectedCount: ids.length,
          ...(firstPinnedVid ? { pinnedVersionId: firstPinnedVid } : {}),
          ...(pinnedMapStr ? { pinnedVersionMap: pinnedMapStr } : {}),
        },
      },
    };
  } else if (projectId) {
    activeContext = {
      appId: 'production.management',
      context: {
        type: 'production.project',
        id: projectId,
        label: conversationTitle.slice(0, 110),
      },
    };
  }

  const chatMessages: AiChatMessage[] = [];

  for (const row of ordered) {
    const isTrigger = row.id === triggerMessage.id;
    const baseText = (isTrigger ? extractedPrompt : row.body).trim();
    if (row.sender_kind === 'agent') {
      const digest = summarizePersistedOutputs(row.metadata);
      const content = digest
        ? `${baseText || '（已返回结构化卡片）'}\n\n[上轮工具返回对象索引]\n${digest}`
        : baseText;
      if (content) chatMessages.push({ role: 'assistant', content });
    } else {
      const refNotes = formatMessageAttachmentsAndRefs(row, byId);
      const content = [baseText, refNotes].filter(Boolean).join('\n');
      if (content) chatMessages.push({ role: 'user', content });
    }
  }

  if (chatMessages.length === 0) {
    const triggerRefNotes = formatMessageAttachmentsAndRefs(
      {
        attachments: triggerMessage.attachments,
        mentions: triggerMessage.mentions,
        reply_to_message_id: triggerMessage.replyToMessageId,
      },
      byId
    );
    chatMessages.push({
      role: 'user',
      content: [extractedPrompt, triggerRefNotes].filter(Boolean).join('\n'),
    });
  }

  return {
    chatMessages,
    activeContext,
    audienceScope,
    snapshotMemberIds: audienceState.memberUserIds,
    effectiveMinSeq,
  };
}
