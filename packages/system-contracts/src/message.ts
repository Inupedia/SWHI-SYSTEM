import { z } from 'zod';
import { UserAvatarSpecSchema } from './avatar.js';
import { BusinessResourceRefSchema } from './business-resource.js';
import { FileRefSchema } from './files-intent.js';

export const ConversationKindSchema = z.enum(['direct', 'group', 'project', 'department']);
export type ConversationKind = z.infer<typeof ConversationKindSchema>;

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

export const MessageSegmentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string().max(8000) }),
  z.object({ kind: z.literal('resource'), resource: BusinessResourceRefSchema }),
]);
export type MessageSegment = z.infer<typeof MessageSegmentSchema>;

export const MessageCardKindSchema = z.enum([
  'project_created',
  'task_assigned',
  'review_updated',
  'handoff_updated',
  'delivery_archived',
]);
export type MessageCardKind = z.infer<typeof MessageCardKindSchema>;

export const MessageCardActionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(40),
  kind: z.enum(['open_app', 'preview_file', 'reveal_file']),
  appId: z.string().trim().min(1).max(64).optional(),
  route: z.string().trim().min(1).max(512).optional(),
  fileRef: FileRefSchema.optional(),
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
  updatedAt: z.string().datetime().optional(),
});
export type MessageCard = z.infer<typeof MessageCardSchema>;

export const MessageItemSchema = z.object({
  id: z.string().uuid(),
  seq: z.number().int().nonnegative(),
  conversationId: z.string().uuid(),
  senderUserId: z.string().uuid(),
  senderDisplayName: z.string().trim().min(1).max(120),
  body: z.string().max(8000),
  segments: z.array(MessageSegmentSchema).optional(),
  mentions: z.array(BusinessResourceRefSchema).default([]),
  attachments: z.array(FileRefSchema).default([]),
  card: MessageCardSchema.nullable().optional(),
  cardKey: z.string().trim().max(160).nullable().optional(),
  recalledAt: z.string().datetime().nullable().optional(),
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
    replyToMessageId: z.string().uuid().optional(),
    clientMessageId: z.string().trim().min(1).max(128).optional(),
  })
  .refine(
    (v) =>
      v.body.trim().length > 0 ||
      v.attachments.length > 0 ||
      v.mentions.length > 0 ||
      (Array.isArray(v.segments) && v.segments.length > 0),
    'Message must contain text, segments, attachments, or mentions'
  );
export type SendMessageInput = z.infer<typeof SendMessageInputSchema>;
