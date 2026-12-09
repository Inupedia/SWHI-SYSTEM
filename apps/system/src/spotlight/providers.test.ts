import { afterEach, describe, expect, it } from 'vitest';
import { collectSpotlightHits, registerSpotlightProvider, resetSpotlightProviders } from './providers';

describe('spotlight providers', () => {
  afterEach(() => {
    resetSpotlightProviders();
  });

  it('aggregates a registered provider without reading an app store, and filters by query', () => {
    const dispose = registerSpotlightProvider({
      id: 'files',
      search: () => [
        {
          id: 'file:report',
          providerId: 'files',
          title: '可研报告.pdf',
          subtitle: '项目资料',
          keywords: ['pdf', '报告'],
          execute: () => undefined,
        },
      ],
    });

    expect(collectSpotlightHits('报告').map((hit) => hit.id)).toEqual(['file:report']);
    expect(collectSpotlightHits('不存在')).toEqual([]);
    dispose();
    expect(collectSpotlightHits('报告')).toEqual([]);
  });
});