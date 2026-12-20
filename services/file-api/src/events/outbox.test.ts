import { BusinessEventSchema } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { outboxRowToBusinessEvent, type OutboxRecordRow } from './outbox.js';

describe('file-api outbox BusinessEvent projection', () => {
  it('maps submission.confirmed outbox row to canonical file.submission.committed BusinessEvent', () => {
    const row: OutboxRecordRow = {
      seq: '42',
      event_id: '11111111-1111-4111-8111-111111111111',
      event_type: 'submission.confirmed',
      location_id: 'space.project',
      parent_id: '22222222-2222-4222-8222-222222222222',
      node_id: '33333333-3333-4333-8333-333333333333',
      version_id: '44444444-4444-4444-8444-444444444444',
      action: 'submission.confirmed',
      actor_user_id: '55555555-5555-4555-8555-555555555555',
      visibility: {
        locationCategory: 'project',
        ownerUserId: '55555555-5555-4555-8555-555555555555',
        ownerLogin: 'pm_engineer',
      },
      payload: {
        projectId: 'proj-ydjm',
        holdId: '66666666-6666-4666-8666-666666666666',
        correlationId: 'req-sub-001',
      },
      created_at: new Date('2026-12-20T09:00:00.000Z'),
      dispatched_at: null,
    };

    const event = outboxRowToBusinessEvent(row);
    const parsed = BusinessEventSchema.parse(event);
    expect(parsed.type).toBe('file.submission.committed');
    expect(parsed.source).toBe('system.files');
    expect(parsed.projectId).toBe('proj-ydjm');
    expect(parsed.correlationId).toBe('req-sub-001');
    expect(parsed.seq).toBe(42);
    expect(parsed.resource).toEqual({
      v: 1,
      type: 'file',
      id: '33333333-3333-4333-8333-333333333333',
      provider: 'system.files',
      projectId: 'proj-ydjm',
      versionId: '44444444-4444-4444-8444-444444444444',
    });
  });

  it('maps version.published outbox row to file.version.created with fallback actorId', () => {
    const row: OutboxRecordRow = {
      seq: 7,
      event_id: 'evt-ver-7',
      event_type: 'version.published',
      location_id: 'space.personal',
      parent_id: null,
      node_id: '33333333-3333-4333-8333-333333333333',
      version_id: '44444444-4444-4444-8444-444444444444',
      action: 'version.published',
      actor_user_id: null,
      visibility: null,
      payload: { version: 2 },
      created_at: new Date('2026-12-20T09:10:00.000Z'),
      dispatched_at: null,
    };

    const parsed = BusinessEventSchema.parse(outboxRowToBusinessEvent(row));
    expect(parsed.type).toBe('file.version.created');
    expect(parsed.actorId).toBe('system');
    expect(parsed.payload).toMatchObject({ version: 2, locationId: 'space.personal', action: 'version.published' });
  });
});
