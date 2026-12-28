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
  sender_kind: string | null;
  sender_display_name: string;
  body: string;
  attachments: unknown;
  mentions: unknown;
  metadata: Record<string, unknown> | null;
  reply_to_message_id: string | null;
}

function summarizePersistedOutputs(rawMetadata: Record<string, unknown> | null): string {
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
      const committed =
        Array.isArray(rawMetadata?.committedPlanTokens) &&
        out.planToken &&
        rawMetadata.committedPlanTokens.includes(out.planToken);
      lines.push(
        `变更方案「${out.title}」(${out.toolId}, 状态=${committed ? '已确认执行' : '待用户确认'}): ${out.summary}`
      );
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
      if (snippet) parts.push(`[回复引用 ${quoted.sender_display_name}]: ${snippet}`);
    }
  }
  if (Array.isArray(row.attachments) && row.attachments.length > 0) {
    const fileIds: string[] = [];
    for (const raw of row.attachments) {
      const parsed = FileRefSchema.safeParse(raw);
      if (parsed.success) fileIds.push(parsed.data.resourceId);
    }
    if (fileIds.length > 0) {
      parts.push(`[附带文件引用 UUID (${fileIds.length} 项)]: ${fileIds.join(', ')}`);
    }
  }
  if (Array.isArray(row.mentions) && row.mentions.length > 0) {
    const resourceNotes: string[] = [];
    for (const raw of row.mentions) {
      const parsed = BusinessResourceRefSchema.safeParse(raw);
      if (parsed.success && parsed.data.type !== 'user') {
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

  const [membersRes, historyRes] = await Promise.all([
    isDirectAgentChat
      ? Promise.resolve({ rows: [] as Array<{ user_id: string }> })
      : pool.query<{ user_id: string }>(
          `SELECT user_id::text AS user_id
           FROM msg_conversation_members
           WHERE conversation_id = $1 AND COALESCE(member_kind, 'user') = 'user'`,
          [conversationId]
        ),
    pool.query<HistoryMessageRow>(
      `SELECT id, sender_kind, sender_display_name, body, attachments, mentions, metadata, reply_to_message_id
       FROM msg_messages
       WHERE conversation_id = $1 AND seq >= $2 AND recalled_at IS NULL
         AND COALESCE(status, 'complete') = 'complete'
         AND COALESCE(sender_kind, 'user') IN ('user', 'agent')
       ORDER BY seq DESC
       LIMIT 14`,
      [conversationId, visibleFromSeq]
    ),
  ]);

  const audienceScope: AiAudienceScope = isDirectAgentChat
    ? { mode: 'private', conversationKind: 'direct' }
    : {
        mode: 'shared',
        conversationKind,
        projectId,
        memberUserIds: membersRes.rows
          .map((r) => r.user_id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      };

  let activeContext: AiActiveWorkspaceContext | null = null;
  if (isDirectAgentChat && explicitActiveContext) {
    activeContext = explicitActiveContext;
  } else if (triggerMessage.attachments && triggerMessage.attachments.length > 0) {
    const ids = triggerMessage.attachments.map((a) => a.resourceId);
    activeContext = {
      appId: 'files.workspace',
      context: {
        type: 'files.selection',
        id: ids[0]!,
        label: `消息附件（共 ${ids.length} 项）`,
        selectionIds: ids,
        attributes: { selectedCount: ids.length },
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

  const ordered = [...historyRes.rows].reverse();
  const byId = new Map(ordered.map((r) => [r.id, r]));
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
    chatMessages.push({ role: 'user', content: extractedPrompt });
  }

  return { chatMessages, activeContext, audienceScope };
}
