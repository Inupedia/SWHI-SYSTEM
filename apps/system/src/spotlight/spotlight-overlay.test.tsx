import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { GrantedApp } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import { withMockWorkspace } from '../test-utils/mock-workspace';
import { SpotlightContextBar } from './SpotlightAiIntentPanel';
import { SpotlightDraftComposer } from './SpotlightDraftComposer';
import { SpotlightOverlay } from './SpotlightOverlay';
import { buildSpotlightActionDescriptors } from './useSpotlightAiIntent';
import {
  buildAppSpotlightCommandEntries,
  createSpotlightInputSession,
  evaluateInputSessionStatus,
} from './spotlight-model';

function makeStaticManifestApp(): GrantedApp {
  return {
    manifest: {
      schemaVersion: 1,
      id: 'im.message',
      version: '1.0.0',
      name: '消息协作',
      description: '企业内部项目沟通',
      aliases: ['消息', 'message'],
      icon: 'icon:message',
      category: 'communication',
      trustMode: 'trusted_internal',
      entry: 'http://127.0.0.1:5199/',
      allowedOrigins: ['http://127.0.0.1:5199'],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 960,
        defaultHeight: 640,
        minWidth: 480,
        minHeight: 320,
        singleton: true,
        resizable: true,
        maximizable: true,
      },
      sandbox: { allowSameOrigin: true, allowForms: true },
      appearance: {
        support: 'full',
        tokenVersion: 1,
        supportedModes: ['light', 'dark'],
        supportsDensity: true,
      },
      widgets: [],
      capabilities: ['window:title', 'navigation:receive'],
      spotlightCommands: [
        {
          id: 'view-unread',
          title: '查看未读消息',
          subtitle: '打开未读会话列表',
          group: '消息',
          keywords: ['未读', 'unread'],
          route: '/unread',
          requiredPermission: 'im:message:read',
        },
      ],
      sdkVersion: { min: 1, max: 1 },
    },
    grantedCapabilities: ['window:title', 'navigation:receive'],
    grantedPermissions: ['im:message:read', 'im:message:send'],
    enabled: true,
    revision: 1,
  };
}

describe('SpotlightOverlay ARIA combobox, static manifest discovery & draft composer', () => {
  it('renders a valid ARIA combobox input wired to listbox options without nested buttons', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<SpotlightOverlay />, {
        configureCore: (core) => {
          core.setOverlay('spotlight');
        },
      })
    );

    expect(html).toContain('data-testid="spotlight-input"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-autocomplete="list"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('aria-controls="spotlight-results-listbox"');
    expect(html).toContain('aria-activedescendant="spotlight-option-0"');
    expect(html).toContain('id="spotlight-results-listbox"');
    expect(html).toContain('role="listbox"');

    const optionMatches = [...html.matchAll(/<li\b[^>]*role="option"[^>]*>([\s\S]*?)<\/li>/g)];
    expect(optionMatches.length).toBeGreaterThan(0);
    for (const match of optionMatches) {
      expect(match[0]).toContain('data-testid="spotlight-item-');
      expect(match[1]).not.toMatch(/<button\b/i);
    }
  });

  it('does not render static 应用快捷入口 manifest commands in Spotlight listbox while surfacing granted apps', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<SpotlightOverlay />, {
        configureCore: (core) => {
          core.registerCatalog([makeStaticManifestApp()]);
          core.setOverlay('spotlight');
        },
      })
    );

    expect(html).not.toContain('应用快捷入口');
    expect(html).not.toContain('data-testid="spotlight-item-manifest-cmd:im.message:view-unread"');
    expect(html).toContain('data-testid="spotlight-item-app:im.message"');
  });

  it('renders locked target, context-switch drift warning, and execution error in SpotlightDraftComposer as plain text', () => {
    const app = makeStaticManifestApp();
    let capturedHtml = '';
    withMockWorkspace(<div />, {
      configureCore: (core) => {
        core.registerCatalog([app]);
        const launched = core.launchApp('im.message');
        if (!launched.ok) throw new Error('launch failed');
        core.markAppReady(launched.value.instance.id);
        core.setWindowCommands(launched.value.window.id, [
          {
            id: 'send-group-message',
            title: '发送消息',
            mode: 'draft',
            requiredPermission: 'im:message:send',
            target: { id: 'group-a', type: 'project-group', label: '水利一期项目群' },
            input: { placeholder: '输入消息草稿…', submitLabel: '生成草稿并确认' },
          },
        ]);
        const { dynamicEntries } = buildAppSpotlightCommandEntries(core.getState());
        const session = createSpotlightInputSession(dynamicEntries[0]!);
        if (!session) throw new Error('expected draft session');

        // App switches active group while user is composing
        core.setWindowCommands(launched.value.window.id, [
          {
            id: 'send-group-message',
            title: '发送消息',
            mode: 'draft',
            requiredPermission: 'im:message:send',
            target: { id: 'group-b', type: 'project-group', label: '防汛调度群' },
          },
        ]);
        const liveStatus = evaluateInputSessionStatus(core.getState(), session);

        capturedHtml = renderToStaticMarkup(
          <SpotlightDraftComposer
            session={session}
            liveStatus={liveStatus}
            draftText="明天核对图纸"
            submitting={false}
            executionError="原目标群已归档，已阻止提交"
            onDraftChange={() => {}}
            onCancel={() => {}}
            onSubmit={() => {}}
          />
        );
      },
    });

    expect(capturedHtml).toContain('data-testid="spotlight-draft-composer"');
    expect(capturedHtml).toContain('data-testid="spotlight-locked-target"');
    expect(capturedHtml).toContain('水利一期项目群');
    expect(capturedHtml).toContain('data-testid="spotlight-target-warning"');
    expect(capturedHtml).toContain('防汛调度群');
    expect(capturedHtml).toContain('不会静默改投新目标');
    expect(capturedHtml).toContain('data-testid="spotlight-execution-error"');
    expect(capturedHtml).toContain('原目标群已归档，已阻止提交');
  });

  it('freezes draft input while submitting so in-flight typing cannot be lost (P1-3)', () => {
    const app = makeStaticManifestApp();
    let capturedHtml = '';
    withMockWorkspace(<div />, {
      configureCore: (core) => {
        core.registerCatalog([app]);
        const launched = core.launchApp('im.message');
        if (!launched.ok) throw new Error('launch failed');
        core.markAppReady(launched.value.instance.id);
        core.setWindowCommands(launched.value.window.id, [
          {
            id: 'send-group-message',
            title: '发送消息',
            mode: 'draft',
            requiredPermission: 'im:message:send',
            target: { id: 'group-a', type: 'project-group', label: '水利一期项目群' },
          },
        ]);
        const { dynamicEntries } = buildAppSpotlightCommandEntries(core.getState());
        const session = createSpotlightInputSession(dynamicEntries[0]!)!;
        capturedHtml = renderToStaticMarkup(
          <SpotlightDraftComposer
            session={session}
            liveStatus={{ kind: 'ok', severity: 'none', message: null }}
            draftText="提交中冻结草稿"
            submitting={true}
            executionError={null}
            onDraftChange={() => {}}
            onCancel={() => {}}
            onSubmit={() => {}}
          />
        );
      },
    });

    expect(capturedHtml).toContain('data-testid="spotlight-command-input"');
    expect(capturedHtml).toMatch(/readonly=""/i);
    expect(capturedHtml).toContain('aria-busy="true"');
    expect(capturedHtml).toContain('校验中…');
  });

  it('does not render SpotlightOverlay when session is locked even if activeOverlay was still spotlight (P2-1)', () => {
    const html = renderToStaticMarkup(
      withMockWorkspace(<SpotlightOverlay />, {
        configureCore: (core) => {
          core.setOverlay('spotlight');
        },
        snapshotOverrides: {
          session: {
            status: 'locked',
            user: {
              id: 'u-1',
              login: 'tester',
              displayName: '测试用户',
              roles: ['employee'],
              status: 'active',
            },
            expiresAt: '2027-01-01T00:00:00.000Z',
            lockedAt: '2026-12-15T00:00:00.000Z',
            csrfToken: 'test-csrf-token-123456',
            serverTime: '2026-12-15T00:00:00.000Z',
            timezone: 'Asia/Shanghai',
          },
        },
      })
    );

    expect(html).not.toContain('data-testid="spotlight-overlay"');
    expect(html).not.toContain('data-testid="spotlight-input"');
  });

  it('generates unique React keys for multi-instance same-id commands while deduplicating static manifest entries (P2-3)', () => {
    const multiInstanceApp: GrantedApp = {
      ...makeStaticManifestApp(),
      manifest: {
        ...makeStaticManifestApp().manifest,
        window: {
          ...makeStaticManifestApp().manifest.window,
          singleton: false,
        },
      },
    };
    let win1Id = '';
    let win2Id = '';
    let dynamicIds: string[] = [];
    let staticIds: string[] = [];
    let afterCloseEntries: ReturnType<typeof buildAppSpotlightCommandEntries>['dynamicEntries'] = [];

    withMockWorkspace(<div />, {
      configureCore: (core) => {
        core.registerCatalog([multiInstanceApp]);
        const launch1 = core.launchApp('im.message');
        const launch2 = core.launchApp('im.message');
        if (!launch1.ok || !launch2.ok) throw new Error('launch failed');
        win1Id = launch1.value.window.id;
        win2Id = launch2.value.window.id;
        core.markAppReady(launch1.value.instance.id);
        core.markAppReady(launch2.value.instance.id);

        core.setWindowCommands(win1Id, [
          {
            id: 'send',
            title: '发送消息',
            mode: 'draft',
            target: { id: 'group-1', type: 'project-group', label: '群 1' },
          },
          {
            id: 'view-unread',
            title: '查看未读消息（实时）',
            route: '/unread',
          },
        ]);
        core.setWindowCommands(win2Id, [
          {
            id: 'send',
            title: '发送消息',
            mode: 'draft',
            target: { id: 'group-2', type: 'project-group', label: '群 2' },
          },
        ]);

        const built = buildAppSpotlightCommandEntries(core.getState());
        dynamicIds = built.dynamicEntries.map((e) => e.id);
        staticIds = built.staticEntries.map((e) => e.id);

        // Reorder focus and close win1 -> win2 retains its exact target & window binding
        core.focusWindow(win1Id);
        core.closeWindow(win1Id, { force: true });
        afterCloseEntries = buildAppSpotlightCommandEntries(core.getState()).dynamicEntries;
      },
    });

    expect(new Set(dynamicIds).size).toBe(dynamicIds.length);
    expect(dynamicIds).toContain(`app-cmd:im.message:${win1Id}:send`);
    expect(dynamicIds).toContain(`app-cmd:im.message:${win2Id}:send`);
    // Static manifest command `view-unread` is still deduplicated by (appId, commandId)
    expect(staticIds).not.toContain('manifest-cmd:im.message:view-unread');
    expect(afterCloseEntries).toHaveLength(1);
    expect(afterCloseEntries[0]).toMatchObject({
      id: `app-cmd:im.message:${win2Id}:send`,
      windowId: win2Id,
      target: { id: 'group-2', type: 'project-group', label: '群 2' },
    });
  });

  it('renders activeContext in SpotlightContextBar and supports static manifest mode: draft cold-start sessions', () => {
    const html = renderToStaticMarkup(
      <SpotlightContextBar
        activeContext={{
          appId: 'production.management',
          context: { type: 'project', id: 'PRJ-2026-01', label: '引水隧洞工程' },
        }}
        appName="生产管理"
      />
    );
    expect(html).toContain('data-testid="spotlight-context-preview"');
    expect(html).toContain('生产管理');
    expect(html).toContain('PRJ-2026-01');
    expect(html).toContain('引水隧洞工程');

    const draftManifestApp = makeStaticManifestApp();
    draftManifestApp.manifest.spotlightCommands?.push({
      id: 'quick-draft',
      title: '快速起草项目通知',
      description: '在未启动应用时直接起草通知并唤醒应用确认',
      route: '/new',
      mode: 'draft',
      paramsSchema: {
        priority: {
          type: 'enum',
          enumValues: ['normal', 'high'],
          description: '优先级',
          required: true,
        },
      },
      keywords: ['起草', '通知'],
    });

    let builtStatic: ReturnType<typeof buildAppSpotlightCommandEntries>['staticEntries'] = [];
    withMockWorkspace(<div />, {
      configureCore: (core) => {
        core.registerCatalog([draftManifestApp]);
        builtStatic = buildAppSpotlightCommandEntries(core.getState()).staticEntries;
      },
    });
    const draftEntry = builtStatic.find((e) => e.commandId === 'quick-draft');
    expect(draftEntry).toBeDefined();
    expect(draftEntry?.mode).toBe('draft');
    const session = createSpotlightInputSession(draftEntry!, { priority: 'high' });
    expect(session?.source).toBe('manifest');
    expect(session?.lockedParams).toEqual({ priority: 'high' });

    const descriptors = buildSpotlightActionDescriptors([], builtStatic);
    expect(descriptors.find((d) => d.commandId === 'quick-draft')?.paramsSchema).toHaveProperty(
      'priority'
    );
  });
});
