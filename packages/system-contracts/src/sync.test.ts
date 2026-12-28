import { describe, expect, it } from 'vitest';
import {
  PublishPlatformSyncEventInputSchema,
  SyncInvalidationEventSchema,
  isAppAllowedToPublishSyncTopic,
} from './sync.js';

describe('cross-app sync contracts', () => {
  it('enforces strict per-app topic publisher allowlist', () => {
    expect(isAppAllowedToPublishSyncTopic('ai.workspace', 'ai.agents.changed')).toBe(true);
    expect(isAppAllowedToPublishSyncTopic('ai.workspace', 'files.node.changed')).toBe(false);
    expect(isAppAllowedToPublishSyncTopic('system.message', 'message.unread.changed')).toBe(true);
    expect(isAppAllowedToPublishSyncTopic('system.message', 'ai.agents.changed')).toBe(false);
    expect(isAppAllowedToPublishSyncTopic('system.shell', 'catalog.apps.changed')).toBe(true);
  });

  it('rejects resourceId or projectId on non-user scopes to prevent side-channel leaks', () => {
    expect(
      PublishPlatformSyncEventInputSchema.safeParse({
        topic: 'ai.agents.changed',
        scope: { kind: 'broadcast' },
        resourceId: 'private-agent',
      }).success
    ).toBe(false);

    expect(
      PublishPlatformSyncEventInputSchema.safeParse({
        topic: 'files.node.changed',
        scope: { kind: 'app', appId: 'files.workspace' },
        resourceId: 'node-123',
      }).success
    ).toBe(false);

    expect(
      PublishPlatformSyncEventInputSchema.safeParse({
        topic: 'files.node.changed',
        scope: {
          kind: 'users',
          userIds: ['11111111-1111-4111-8111-111111111111'],
          appId: 'files.workspace',
        },
        resourceId: 'node-123',
      }).success
    ).toBe(true);
  });

  it('validates canonical SyncInvalidationEvent envelopes', () => {
    const parsed = SyncInvalidationEventSchema.safeParse({
      eventId: 'evt-12345678',
      topic: 'ai.agents.changed',
      sourceAppId: 'ai.workspace',
      occurredAt: new Date().toISOString(),
    });
    expect(parsed.success).toBe(true);
  });
});
