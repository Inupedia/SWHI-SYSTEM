import { describe, expect, it } from 'vitest';
import { defineAppWidgets, defineWidget } from './widgets.js';
import { defineWorkspaceApp } from './define-app.js';

describe('@swhi/system-sdk/widgets', () => {
  it('supports ergonomic defineWidget syntax with views, supportedSizes, provider, and refreshInterval', () => {
    const recentFiles = defineWidget({
      id: 'files.workspace.recent',
      title: '最近文件',
      description: '最近访问的企业文件',
      supportedSizes: ['sm', 'md', 'lg'],
      defaultSize: 'md',
      provider: 'files.workspace.recent',
      views: {
        sm: { renderer: 'metric' },
        md: { renderer: 'list', maxItems: 3 },
        lg: { renderer: 'file-list', maxItems: 6, showOwner: true, showModifiedTime: true },
      },
      refreshInterval: 60_000,
    });

    expect(recentFiles.id).toBe('files.workspace.recent');
    expect(recentFiles.rendererKind).toBe('file-list');
    expect(recentFiles.allowedSizes).toEqual(['sm', 'md', 'lg']);
    expect(recentFiles.defaultSize).toBe('md');
    expect(recentFiles.dataProviderKey).toBe('files.workspace.recent');
    expect(recentFiles.refreshIntervalMs).toBe(60_000);
    expect(recentFiles.views?.lg).toMatchObject({
      renderer: 'file-list',
      maxItems: 6,
      showOwner: true,
      showModifiedTime: true,
    });
    expect(Object.isFrozen(recentFiles)).toBe(true);
  });

  it('rejects invalid defaultSize outside supportedSizes', () => {
    expect(() =>
      defineWidget({
        id: 'files.workspace.bad',
        title: '非法尺寸',
        supportedSizes: ['sm', 'md'],
        defaultSize: 'lg',
        provider: 'files.workspace.recent',
      })
    ).toThrow(/defaultSize/i);
  });

  it('validates app namespace, uniqueness, and integrates cleanly into defineWorkspaceApp', () => {
    const widgets = defineAppWidgets('production.management', [
      {
        id: 'production.management.project-progress',
        title: '项目进度',
        description: '跟踪单个或多个工程项目的完成率与里程碑',
        rendererKind: 'progress',
        supportedSizes: ['sm', 'md', 'lg'],
        defaultSize: 'md',
        provider: 'production.management.project-progress',
        allowMultiple: true,
        configFields: [
          {
            key: 'projectId',
            label: '项目编号',
            type: 'text',
            placeholder: '留空汇总全部项目',
          },
        ],
      },
    ]);

    expect(widgets).toHaveLength(1);
    expect(widgets[0]?.allowMultiple).toBe(true);

    const manifest = defineWorkspaceApp({
      schemaVersion: 1,
      id: 'production.management',
      version: '1.0.0',
      name: '生产项目管理',
      description: '项目生产管理',
      aliases: ['PM'],
      icon: 'icon:briefcase',
      category: 'engineering',
      trustMode: 'trusted_internal',
      entry: 'http://127.0.0.1:5177/',
      allowedOrigins: ['http://127.0.0.1:5177'],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 1120,
        defaultHeight: 760,
        minWidth: 640,
        minHeight: 480,
        singleton: true,
        resizable: true,
        maximizable: true,
      },
      sandbox: { allowSameOrigin: true, allowForms: true },
      appearance: { support: 'full' },
      capabilities: ['window:title', 'theme:read'],
      widgets: [...widgets],
      sdkVersion: { min: 1, max: 1 },
    });

    expect(manifest.widgets).toHaveLength(1);
    expect(manifest.widgets[0]?.id).toBe('production.management.project-progress');

    expect(() =>
      defineAppWidgets('production.management', [
        {
          id: 'files.workspace.spoofed',
          title: '跨命名空间',
          supportedSizes: ['sm'],
          defaultSize: 'sm',
          provider: 'production.management.project-progress',
        },
      ])
    ).toThrow(/namespaced/);
  });
});
