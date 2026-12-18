import { describe, expect, it } from 'vitest';
import {
  getWidgetPixelSize,
  parseWidgetConfigParam,
  resolveWidgetSize,
  serializeWidgetConfigParam,
} from '@swhi/system-contracts';
import { validateWidgetData } from './widget-registry';

describe('Widget standard data validation, sizing & error isolation (T17 / W01 / W05)', () => {
  it('accepts all 8 standard widget data payloads including progress, file-list, chart, activity, and quick-actions', () => {
    const now = new Date().toISOString();
    expect(
      validateWidgetData({
        kind: 'metric',
        headline: '已授权应用',
        value: '3',
        unit: '个',
        status: 'positive',
        secondaryMetrics: [{ label: '未读', value: '2 条', tone: 'warning' }],
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'list',
        heading: '通知',
        totalCount: 1,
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

    expect(
      validateWidgetData({
        kind: 'progress',
        heading: '项目进度',
        subject: '引大济岷工程',
        percent: 72,
        stage: '施工图设计',
        overdueCount: 1,
        status: 'warning',
        breakdown: [{ id: 'b1', label: '水工', percent: 80, detail: '4/5', status: 'positive' }],
        milestones: [{ id: 'm1', title: '阶段评审', dateLabel: '07-15', done: false, overdue: false }],
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'file-list',
        heading: '最近文件',
        totalCount: 5,
        files: [
          {
            id: 'f1',
            name: '大坝断面图.dwg',
            extension: '.dwg',
            locationLabel: '项目空间',
            ownerLabel: 'alice',
            action: { appId: 'files.workspace', route: '/location/space.project?node=f1' },
          },
        ],
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'chart',
        heading: '水库实时水位',
        value: '512.4',
        unit: 'm',
        chartType: 'line',
        points: [
          { label: '08:00', value: 511.8 },
          { label: '10:00', value: 512.4 },
        ],
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'activity',
        heading: '协同动态',
        items: [{ id: 'a1', actor: '张工', title: '提交了水工提资单', timeLabel: '10分钟前' }],
        updatedAt: now,
      }).ok
    ).toBe(true);

    expect(
      validateWidgetData({
        kind: 'quick-actions',
        heading: '常用入口',
        actions: [
          { id: 'q1', label: '新建任务', action: { appId: 'production.management', route: '/projects' } },
        ],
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
    expect(
      validateWidgetData({
        kind: 'file-list',
        heading: 'bad file route',
        totalCount: 1,
        files: [
          {
            id: 'f1',
            name: 'evil.pdf',
            action: { appId: 'files.workspace', route: '//evil.example.com/phish' },
          },
        ],
        updatedAt: new Date().toISOString(),
      }).ok
    ).toBe(false);
  });

  it('validates unified pixel sizing, size fallback, and safe config serialization', () => {
    expect(getWidgetPixelSize('sm')).toEqual({ columns: 1, rows: 1, width: 164, height: 164 });
    expect(getWidgetPixelSize('md')).toEqual({ columns: 2, rows: 1, width: 344, height: 164 });
    expect(getWidgetPixelSize('lg')).toEqual({ columns: 2, rows: 2, width: 344, height: 344 });
    expect(resolveWidgetSize('lg', ['sm', 'md'], 'sm')).toBe('sm');
    expect(resolveWidgetSize('lg', ['sm', 'md', 'lg'], 'sm')).toBe('lg');

    const encoded = serializeWidgetConfigParam({ projectId: ' proj-1 ', empty: '   ', active: true });
    expect(encoded).toBe('{"active":true,"projectId":"proj-1"}');
    expect(parseWidgetConfigParam(encoded)).toEqual({
      ok: true,
      config: { active: true, projectId: 'proj-1' },
    });
    expect(parseWidgetConfigParam('{not-json').ok).toBe(false);
    expect(parseWidgetConfigParam('{"bad key!":1}').ok).toBe(false);
  });
});
