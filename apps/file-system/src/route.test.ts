import { describe, expect, it } from 'vitest';
import { readHostRouteParams, resolveMode } from './route';

describe('file-system route helpers', () => {
  it('reads mode and intent from swhi_route', () => {
    const params = readHostRouteParams(
      '?swhi_route=%2F%3Fmode%3Dpicker%26intentSessionId%3Dintent-abc123%26requestId%3Dreq-1'
    );
    expect(resolveMode(params)).toBe('picker');
    expect(params.get('intentSessionId')).toBe('intent-abc123');
    expect(params.get('requestId')).toBe('req-1');
  });

  it('falls back to top-level mode', () => {
    expect(resolveMode(readHostRouteParams('?mode=save'))).toBe('save');
    expect(resolveMode(readHostRouteParams(''))).toBe('browse');
  });
});
