import { describe, expect, it } from 'vitest';
import { validateWidgetData } from './widget-registry';

describe('Widget standard data validation & error isolation (T17)', () => {
  it('accepts valid metric, list, and timeline payloads', () => {
    const now = new Date().toISOString();
    expect(
      validateWidgetData({
        kind: 'metric',
        headline: '已授权应用',
        value: '3',
        unit: '个',
        status: 'positive',
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'list',
        heading: '通知',
        items: [{ id: '1', title: '测试条目' }],
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'timeline',
        heading: '状态',
        events: [{ id: 'e1', timeLabel: '10:00', title: '已就绪', state: 'done' }],
        updatedAt: now,
      }).ok
    ).toBe(true);
  });

  it('rejects malformed or unsafe widget payloads cleanly without throwing', () => {
    expect(validateWidgetData(null).ok).toBe(false);
    expect(validateWidgetData({ kind: 'html', raw: '<script>alert(1)</script>' }).ok).toBe(false);
    expect(
      validateWidgetData({
        kind: 'list',
        heading: 'bad action',
        items: [
          {
            id: '1',
            title: 'bad',
            action: { appId: 'a', route: 'javascript:alert(1)' },
          },
        ],
        updatedAt: new Date().toISOString(),
      }).ok
    ).toBe(false);
  });
});
