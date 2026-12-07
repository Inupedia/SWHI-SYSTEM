import { defineWorkspaceApp } from '@swhi/system-sdk';

export const S01_APP_ID = 's01.production';

export function buildS01Manifest(entryUrl: string) {
  const origin = new URL(entryUrl).origin;
  return defineWorkspaceApp({
    schemaVersion: 1,
    id: S01_APP_ID,
    version: '0.1.0-round1',
    name: '生产项目管理',
    description: '工程勘测设计项目资源库、策划计划、派工、设计校审与跨项目负荷核对（S01）',
    aliases: ['s01', 'shengchan', 'xiangmu', 'production', 'projects', 'gantt'],
    icon: 'icon:projects',
    accentColor: '#2563eb',
    category: 'engineering',
    trustMode: 'trusted_internal',
    entry: entryUrl,
    allowedOrigins: [origin],
    defaultRoute: '/library',
    window: {
      defaultMode: 'maximized',
      defaultWidth: 1240,
      defaultHeight: 740,
      minWidth: 760,
      minHeight: 480,
      singleton: true,
      resizable: true,
      maximizable: true,
    },
    sandbox: {
      allowSameOrigin: true,
      allowForms: true,
    },
    capabilities: [
      'window:title',
      'window:control',
      'theme:read',
      'notification:create',
      'context:write',
      'navigation:receive',
      'session:summary',
    ],
    widgets: [
      {
        id: 's01.production.notification-summary',
        title: 'S01 生产动态',
        description: '无需打开窗口即可查看生产项目管理授权消息与提醒',
        rendererKind: 'metric',
        allowedSizes: ['sm', 'md'],
        defaultSize: 'sm',
        dataProviderKey: 'app.notification-summary',
        refreshIntervalMs: 30_000,
      },
    ],
    sdkVersion: { min: 1, max: 1 },
  });
}
