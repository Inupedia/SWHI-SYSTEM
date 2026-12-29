import { z } from 'zod';
import { AppIdSchema } from './app.js';

export const SYNC_TOPICS = [
  'ai.agents.changed',
  'ai.skills.changed',
  'ai.policies.changed',
  'ai.models.changed',
  'catalog.apps.changed',
  'catalog.widgets.changed',
  'session.grants.changed',
  'session.profile.changed',
  'notifications.changed',
  'todos.changed',
  'message.unread.changed',
  'files.node.changed',
  'files.space.changed',
  'pm.project.changed',
  'pm.task.changed',
] as const;

export const SyncTopicSchema = z.enum(SYNC_TOPICS);
export type SyncTopic = z.infer<typeof SyncTopicSchema>;

/**
 * Authoritative publisher allowlist by `appId` / `serviceId` (SSOT shared by
 * Desktop Host `HostRpcBridge` and `platform-api` `/api/v1/internal/events/publish`).
 */
export const APP_ALLOWED_SYNC_TOPICS: Readonly<Record<string, readonly SyncTopic[]>> = {
  'ai.workspace': ['ai.agents.changed', 'ai.skills.changed', 'ai.policies.changed', 'ai.models.changed'],
  'system.message': ['message.unread.changed', 'notifications.changed', 'todos.changed'],
  'files.workspace': ['files.node.changed', 'files.space.changed'],
  'production.management': [
    'pm.project.changed',
    'pm.task.changed',
    'files.space.changed',
    'files.node.changed',
    'todos.changed',
    'notifications.changed',
  ],
  'factory.workspace': ['catalog.apps.changed', 'catalog.widgets.changed'],
  'factory.publisher': ['catalog.apps.changed', 'catalog.widgets.changed'],
};

export function isAppAllowedToPublishSyncTopic(publisherId: string, topic: SyncTopic): boolean {
  if (publisherId === 'system.shell' || publisherId === 'platform.api') {
    return true;
  }
  const allowed = APP_ALLOWED_SYNC_TOPICS[publisherId];
  return Array.isArray(allowed) && allowed.includes(topic);
}

export const SyncInvalidateRequestSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128).optional(),
    topic: SyncTopicSchema,
    resourceId: z.string().trim().min(1).max(128).optional(),
    projectId: z.string().trim().min(1).max(128).optional(),
  })
  .strict();
export type SyncInvalidateRequest = z.infer<typeof SyncInvalidateRequestSchema>;

export const SyncInvalidationEventSchema = z.object({
  eventId: z.string().trim().min(8).max(128),
  topic: SyncTopicSchema,
  sourceAppId: AppIdSchema.optional(),
  resourceId: z.string().trim().min(1).max(128).optional(),
  projectId: z.string().trim().min(1).max(128).optional(),
  occurredAt: z.string().datetime(),
});
export type SyncInvalidationEvent = z.infer<typeof SyncInvalidationEventSchema>;

export const PlatformEventScopeSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('broadcast'),
  }),
  z.object({
    kind: z.literal('app'),
    appId: AppIdSchema,
  }),
  z.object({
    kind: z.literal('users'),
    userIds: z.array(z.string().uuid()).min(1).max(500),
    appId: AppIdSchema.optional(),
  }),
]);
export type PlatformEventScope = z.infer<typeof PlatformEventScopeSchema>;

/**
 * Internal service-to-platform invalidation publish contract.
 * Side-channel isolation invariant: `resourceId` and `projectId` are strictly prohibited
 * on `broadcast` or `app`-wide scopes so unauthorized users never observe private resource IDs.
 */
export const PublishPlatformSyncEventInputSchema = z
  .object({
    eventId: z.string().trim().min(8).max(128).optional(),
    topic: SyncTopicSchema,
    scope: PlatformEventScopeSchema,
    resourceId: z.string().trim().min(1).max(128).optional(),
    projectId: z.string().trim().min(1).max(128).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.scope.kind !== 'users' && (val.resourceId !== undefined || val.projectId !== undefined)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'resourceId and projectId are only permitted when scope.kind is "users"',
        path: ['scope'],
      });
    }
  });
export type PublishPlatformSyncEventInput = z.infer<typeof PublishPlatformSyncEventInputSchema>;

export const WindowFocusChangedEventSchema = z.object({
  focused: z.boolean(),
});
export type WindowFocusChangedEvent = z.infer<typeof WindowFocusChangedEventSchema>;

export const PlatformStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('connected'),
    serverTime: z.string().datetime(),
  }),
  SyncInvalidationEventSchema.extend({
    type: z.literal('sync.invalidated'),
  }),
  z.object({
    type: z.literal('session.locked'),
  }),
  z.object({
    type: z.literal('session.expired'),
    reason: z.string().max(120).optional(),
  }),
]);
export type PlatformStreamEvent = z.infer<typeof PlatformStreamEventSchema>;
