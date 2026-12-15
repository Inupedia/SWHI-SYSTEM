import { afterEach, describe, expect, it } from 'vitest';
import {
  __resetResourceIntentRouterForTests,
  beginResourcePick,
  cancelAllResourcePicks,
  cancelResourcePick,
  hasPendingResourcePick,
  resolveResourcePick,
} from './resource-intent-router';

afterEach(() => {
  __resetResourceIntentRouterForTests();
});

describe('resource-intent-router', () => {
  it('resolves independent Intent Sessions without cross-talk', async () => {
    const a = beginResourcePick({
      intentSessionId: 'intent-aaaa-01',
      requestId: 'req-a',
      requestingAppId: 'example.sdk-test',
      multiple: false,
    });
    const b = beginResourcePick({
      intentSessionId: 'intent-bbbb-02',
      requestId: 'req-b',
      requestingAppId: 'example.sdk-test',
      multiple: true,
    });

    expect(hasPendingResourcePick('intent-aaaa-01')).toBe(true);
    expect(
      resolveResourcePick({
        intentSessionId: 'intent-bbbb-02',
        requestId: 'req-b',
        resources: [
          {
            resourceId: 'n1',
            kind: 'file',
            appId: 'filesystem.workspace',
            locationId: 'personal',
            name: 'a.pdf',
          },
          {
            resourceId: 'n2',
            kind: 'file',
            appId: 'filesystem.workspace',
            locationId: 'personal',
            name: 'b.pdf',
          },
        ],
      })
    ).toBe(true);

    await expect(b).resolves.toMatchObject({
      intentSessionId: 'intent-bbbb-02',
      requestId: 'req-b',
      resources: [{ resourceId: 'n1' }, { resourceId: 'n2' }],
    });
    expect(hasPendingResourcePick('intent-bbbb-02')).toBe(false);
    expect(hasPendingResourcePick('intent-aaaa-01')).toBe(true);

    expect(cancelResourcePick('intent-aaaa-01', 'req-a', 'User cancelled')).toBe(true);
    await expect(a).rejects.toThrow(/cancelled/i);
  });

  it('rejects multiple resources when session is single-select', async () => {
    const pending = beginResourcePick({
      intentSessionId: 'intent-single',
      requestId: 'req-1',
      requestingAppId: 'example.sdk-test',
      multiple: false,
    });
    const ignored = pending.catch(() => undefined);
    expect(
      resolveResourcePick({
        intentSessionId: 'intent-single',
        requestId: 'req-1',
        resources: [
          {
            resourceId: 'n1',
            kind: 'file',
            appId: 'filesystem.workspace',
            locationId: 'personal',
            name: 'a.pdf',
          },
          {
            resourceId: 'n2',
            kind: 'file',
            appId: 'filesystem.workspace',
            locationId: 'personal',
            name: 'b.pdf',
          },
        ],
      })
    ).toBe(false);
    expect(cancelAllResourcePicks('cleanup')).toBe(1);
    await ignored;
  });
});
