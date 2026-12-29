import { z } from 'zod';
import { AiCollabTaskBoardPayloadSchema } from './ai-team.js';
import { AppIdSchema } from './app.js';
import { UserAvatarSpecSchema } from './avatar.js';
import { BusinessResourceRefSchema } from './business-resource.js';
import { WorkspaceContextRefSchema } from './context.js';
import { FileAccessTierSchema } from './file-permissions.js';
import { FileRefSchema } from './files-intent.js';

export const MENTION_ALL_USER_ID = 'all' as const;

export const ConversationKindSchema = z.enum(['direct', 'group', 'project', 'department']);
export type ConversationKind = z.infer<typeof ConversationKindSchema>;

export const ConversationNotifyLevelSchema = z.enum(['all', 'mentions', 'none']);
export type ConversationNotifyLevel = z.infer<typeof ConversationNotifyLevelSchema>;

export const ConversationMemberKindSchema = z.enum(['user', 'agent']);
export type ConversationMemberKind = z.infer<typeof ConversationMemberKindSchema>;

export const MessageSenderKindSchema = z.enum(['user', 'agent', 'system']);
export type MessageSenderKind = z.infer<typeof MessageSenderKindSchema>;

export const MessageStatusSchema = z.enum(['complete', 'streaming', 'failed']);
export type MessageStatus = z.infer<typeof MessageStatusSchema>;

export const ConversationSummarySchema = z.object({
  id: z.string().uuid(),
  kind: ConversationKindSchema,
  title: z.string().trim().min(1).max(160),
  peerUserId: z.string().uuid().nullable().optional(),
  peerAvatar: UserAvatarSpecSchema.nullable().optional(),
  projectId: z.string().trim().min(1).max(128).nullable().optional(),
  memberCount: z.number().int().nonnegative(),
  unreadCount: z.number().int().nonnegative().default(0),
  hasUnreadMentionMe: z.boolean().default(false),
  notifyLevel: ConversationNotifyLevelSchema.optional(),
  pinnedAt: z.string().datetime().nullable().optional(),
  archivedAt: z.string().datetime().nullable().optional(),
  announcement: z.string().max(1000).nullable().optional(),
  announcementUpdatedAt: z.string().datetime().nullable().optional(),
  lastMessagePreview: z.string().max(240).nullable().optional(),
  lastMessageAt: z.string().datetime().nullable().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

export const CreateConversationInputSchema = z.object({
  kind: ConversationKindSchema.default('group'),
  title: z.string().trim().min(1).max(160),
  projectId: z.string().trim().min(1).max(128).optional(),
  memberUserIds: z.array(z.string().uuid()).max(200).default([]),
});
export type CreateConversationInput = z.infer<typeof CreateConversationInputSchema>;

export const UpdateConversationMemberSettingsInputSchema = z
  .object({
    pinned: z.boolean().optional(),
    archived: z.boolean().optional(),
    notifyLevel: ConversationNotifyLevelSchema.optional(),
  })
  .refine(
    (v) => v.pinned !== undefined || v.archived !== undefined || v.notifyLevel !== undefined,
    'At least one member setting must be provided'
  );
export type UpdateConversationMemberSettingsInput = z.infer<
  typeof UpdateConversationMemberSettingsInputSchema
>;

export const UpdateConversationInfoInputSchema = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    announcement: z.string().trim().max(1000).nullable().optional(),
  })
  .refine(
    (v) => v.title !== undefined || v.announcement !== undefined,
    'title or announcement must be provided'
  );
export type UpdateConversationInfoInput = z.infer<typeof UpdateConversationInfoInputSchema>;

export const MessageSegmentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string().max(8000) }),
  z.object({ kind: z.literal('resource'), resource: BusinessResourceRefSchema }),
  z.object({
    kind: z.literal('code'),
    code: z.string().max(8000),
    language: z.string().trim().max(40).optional(),
  }),
]);
export type MessageSegment = z.infer<typeof MessageSegmentSchema>;

export const MessageCardKindSchema = z.enum([
  'project_created',
  'task_assigned',
  'review_updated',
  'handoff_updated',
  'delivery_archived',
  'tool_call',
  'approval_request',
  'collab_task_board',
]);
export type MessageCardKind = z.infer<typeof MessageCardKindSchema>;

export const MessageCardActionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(40),
  kind: z.enum(['open_app', 'preview_file', 'reveal_file', 'agent_callback']),
  appId: z.string().trim().min(1).max(64).optional(),
  route: z.string().trim().min(1).max(512).optional(),
  fileRef: FileRefSchema.optional(),
  callbackPayload: z.record(z.string(), z.unknown()).optional(),
  primary: z.boolean().optional(),
});
export type MessageCardAction = z.infer<typeof MessageCardActionSchema>;

export const MessageCardSchema = z.object({
  kind: MessageCardKindSchema,
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(240).optional(),
  statusLabel: z.string().trim().max(40).optional(),
  statusTone: z.enum(['neutral', 'brand', 'success', 'warning', 'danger']).optional(),
  fields: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40),
        value: z.string().trim().max(200),
      })
    )
    .max(8)
    .optional(),
  resourceRef: BusinessResourceRefSchema.optional(),
  actions: z.array(MessageCardActionSchema).max(4).optional(),
  collabBoard: AiCollabTaskBoardPayloadSchema.optional(),
  updatedAt: z.string().datetime().optional(),
});
export type MessageCard = z.infer<typeof MessageCardSchema>;

export const MessageForwardOriginSchema = z.object({
  messageId: z.string().uuid(),
  conversationId: z.string().uuid(),
  conversationTitle: z.string().trim().max(160).optional(),
  senderDisplayName: z.string().trim().min(1).max(120),
  createdAt: z.string().datetime(),
});
export type MessageForwardOrigin = z.infer<typeof MessageForwardOriginSchema>;

export const MessageItemSchema = z.object({
  id: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  conversationId: z.string().uuid(),
  senderUserId: z.string().uuid(),
  senderDisplayName: z.string().trim().min(1).max(120),
  senderKind: MessageSenderKindSchema.optional(),
  status: MessageStatusSchema.optional(),
  body: z.string().max(8000),
  segments: z.array(MessageSegmentSchema).optional(),
  mentions: z.array(BusinessResourceRefSchema).default([]),
  attachments: z.array(FileRefSchema).default([]),
  card: MessageCardSchema.nullable().optional(),
  cardKey: z.string().trim().max(160).nullable().optional(),
  recalledAt: z.string().datetime().nullable().optional(),
  editedAt: z.string().datetime().nullable().optional(),
  forwardedFrom: MessageForwardOriginSchema.nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).nullable().optional(),
  reactions: z.record(z.string().min(1).max(16), z.array(z.string().uuid()).max(200)).optional(),
  replyToMessageId: z.string().uuid().nullable().optional(),
  linkedTaskId: z.string().uuid().nullable().optional(),
  clientMessageId: z.string().trim().max(128).nullable().optional(),
  createdAt: z.string().datetime(),
});
export type MessageItem = z.infer<typeof MessageItemSchema>;

export const SendMessageInputSchema = z
  .object({
    body: z.string().max(8000).default(''),
    segments: z.array(MessageSegmentSchema).max(100).optional(),
    mentions: z.array(BusinessResourceRefSchema).max(30).default([]),
    attachments: z.array(FileRefSchema).max(20).default([]),
    attachmentAccessTier: FileAccessTierSchema.optional(),
    attachmentExpiresAt: z.string().datetime().nullable().optional(),
    replyToMessageId: z.string().uuid().optional(),
    clientMessageId: z.string().trim().min(1).max(128).optional(),
    activeContext: z
      .object({
        appId: AppIdSchema,
        context: WorkspaceContextRefSchema,
      })
      .nullable()
      .optional(),
  })
  .refine(
    (v) =>
      v.body.trim().length > 0 ||
      v.attachments.length > 0 ||
      v.mentions.length > 0 ||
      (Array.isArray(v.segments) && v.segments.length > 0),
    'Message must contain text, segments, attachments, or mentions'
  )
  .refine(
    (v) => v.attachmentAccessTier !== 'preview_only_timed' || Boolean(v.attachmentExpiresAt),
    {
      message: 'attachmentExpiresAt is required when attachmentAccessTier is preview_only_timed',
      path: ['attachmentExpiresAt'],
    }
  );
export type SendMessageInput = z.infer<typeof SendMessageInputSchema>;

export const EditMessageInputSchema = z
  .object({
    body: z.string().max(8000).default(''),
    segments: z.array(MessageSegmentSchema).max(100).optional(),
    mentions: z.array(BusinessResourceRefSchema).max(30).default([]),
    attachmentAccessTier: FileAccessTierSchema.optional(),
    attachmentExpiresAt: z.string().datetime().nullable().optional(),
  })
  .refine(
    (v) =>
      v.body.trim().length > 0 ||
      v.mentions.length > 0 ||
      (Array.isArray(v.segments) && v.segments.length > 0),
    'Edited message must contain text, segments, or mentions'
  )
  .refine(
    (v) => v.attachmentAccessTier !== 'preview_only_timed' || Boolean(v.attachmentExpiresAt),
    {
      message: 'attachmentExpiresAt is required when attachmentAccessTier is preview_only_timed',
      path: ['attachmentExpiresAt'],
    }
  );
export type EditMessageInput = z.infer<typeof EditMessageInputSchema>;

export const ForwardMessagesInputSchema = z
  .object({
    messageIds: z.array(z.string().uuid()).min(1).max(20),
    targetConversationIds: z.array(z.string().uuid()).min(1).max(10),
    comment: z.string().trim().max(1000).optional(),
    attachmentAccessTier: FileAccessTierSchema.optional(),
    attachmentExpiresAt: z.string().datetime().nullable().optional(),
  })
  .refine(
    (v) => v.attachmentAccessTier !== 'preview_only_timed' || Boolean(v.attachmentExpiresAt),
    {
      message: 'attachmentExpiresAt is required when attachmentAccessTier is preview_only_timed',
      path: ['attachmentExpiresAt'],
    }
  );
export type ForwardMessagesInput = z.infer<typeof ForwardMessagesInputSchema>;

export const AgentStatusPhaseSchema = z.enum(['idle', 'thinking', 'calling_tool', 'responding']);
export type AgentStatusPhase = z.infer<typeof AgentStatusPhaseSchema>;

export const MessageDeltaEventSchema = z.object({
  type: z.literal('message.delta'),
  conversationId: z.string().uuid(),
  messageId: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  deltaText: z.string().max(8000),
  reasoningDelta: z.string().max(8000).optional(),
  senderUserId: z.string().uuid().optional(),
  senderDisplayName: z.string().trim().max(120).optional(),
  agentSlug: z.string().trim().max(64).optional(),
  status: MessageStatusSchema,
});
export type MessageDeltaEvent = z.infer<typeof MessageDeltaEventSchema>;

export const AgentStatusEventSchema = z.object({
  type: z.literal('agent.status'),
  conversationId: z.string().uuid(),
  agentId: z.string().trim().min(1).max(120),
  agentDisplayName: z.string().trim().min(1).max(120),
  phase: AgentStatusPhaseSchema,
  detail: z.string().trim().max(160).optional(),
});
export type AgentStatusEvent = z.infer<typeof AgentStatusEventSchema>;

export const ConversationPatchSummarySchema = z.object({
  lastMessagePreview: z.string().max(240),
  lastMessageSeq: z.number().int().nonnegative(),
  lastMessageAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  senderUserId: z.string().uuid(),
  mentionedUserIds: z.array(z.string().min(1).max(160)).max(30).optional(),
  hasMentionAll: z.boolean().optional(),
});
export type ConversationPatchSummary = z.infer<typeof ConversationPatchSummarySchema>;

export const TypingUpdatedEventSchema = z.object({
  type: z.literal('typing.updated'),
  conversationId: z.string().uuid(),
  userId: z.string().uuid(),
  displayName: z.string().trim().min(1).max(120),
  isTyping: z.boolean(),
});
export type TypingUpdatedEvent = z.infer<typeof TypingUpdatedEventSchema>;

export const ConversationReadEventSchema = z.object({
  type: z.literal('conversation.read'),
  conversationId: z.string().uuid(),
  userId: z.string().uuid(),
  lastReadSeq: z.number().int().nonnegative(),
});
export type ConversationReadEvent = z.infer<typeof ConversationReadEventSchema>;

export const GlobalMessageSearchHitSchema = z.object({
  messageId: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  conversationId: z.string().uuid(),
  conversationTitle: z.string().max(160),
  conversationKind: ConversationKindSchema,
  senderUserId: z.string().uuid(),
  senderDisplayName: z.string().max(120),
  body: z.string().max(8000),
  hasAttachments: z.boolean(),
  linkedTaskId: z.string().uuid().nullable().optional(),
  createdAt: z.string().datetime(),
});
export type GlobalMessageSearchHit = z.infer<typeof GlobalMessageSearchHitSchema>;

export const ConversationAssetKindSchema = z.enum(['files', 'links', 'tasks']);
export type ConversationAssetKind = z.infer<typeof ConversationAssetKindSchema>;

const AggregatedAssetBaseSchema = z.object({
  id: z.string().min(1).max(240),
  messageId: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  conversationId: z.string().uuid(),
  conversationTitle: z.string().max(160),
  senderDisplayName: z.string().max(120),
  createdAt: z.string().datetime(),
});

export const AggregatedAssetItemSchema = z.discriminatedUnion('kind', [
  AggregatedAssetBaseSchema.extend({
    kind: z.literal('file'),
    file: FileRefSchema,
  }),
  AggregatedAssetBaseSchema.extend({
    kind: z.literal('link'),
    url: z.string().url().max(2048),
    host: z.string().max(255),
    snippet: z.string().max(240),
  }),
  AggregatedAssetBaseSchema.extend({
    kind: z.literal('task'),
    taskId: z.string().min(1).max(160),
    provider: z.string().min(1).max(64),
    title: z.string().max(200),
    snippet: z.string().max(240),
    route: z.string().max(512).optional(),
  }),
]);
export type AggregatedAssetItem = z.infer<typeof AggregatedAssetItemSchema>;

export const ServerConversationDraftSchema = z.object({
  conversationId: z.string().uuid(),
  segments: z.array(MessageSegmentSchema).max(100),
  attachments: z.array(FileRefSchema).max(20),
  replyToMessageId: z.string().uuid().nullable(),
  updatedAt: z.string().datetime(),
});
export type ServerConversationDraft = z.infer<typeof ServerConversationDraftSchema>;

export const UpsertConversationDraftInputSchema = z.object({
  segments: z.array(MessageSegmentSchema).max(100).default([]),
  attachments: z.array(FileRefSchema).max(20).default([]),
  replyToMessageId: z.string().uuid().nullable().optional(),
});
export type UpsertConversationDraftInput = z.infer<typeof UpsertConversationDraftInputSchema>;

export const DraftUpdatedEventSchema = z.object({
  type: z.literal('draft.updated'),
  conversationId: z.string().uuid(),
  userId: z.string().uuid(),
  draft: ServerConversationDraftSchema.nullable(),
});
export type DraftUpdatedEvent = z.infer<typeof DraftUpdatedEventSchema>;

