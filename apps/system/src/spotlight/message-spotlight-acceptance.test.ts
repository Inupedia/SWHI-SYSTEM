import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RPC_PROTOCOL,
  RPC_VERSION,
  type GrantedApp,
  type SpotlightTargetPolicy,
} from '@swhi/system-contracts';
import { createSystem, type SystemCore } from '@swhi/system-core';
import {
  createMessagePortTransport,
  createWorkspaceClient,
  defineWorkspaceApp,
  type WorkspaceClient,
} from '@swhi/system-sdk';
import { HostRpcBridge } from '../application-host/host-rpc-bridge';
import {
  SpotlightCommandRegistry,
  executeSpotlightCommand,
} from './command-dispatcher';
import {
  buildAppSpotlightCommandEntries,
  createSpotlightInputSession,
  evaluateInputSessionStatus,
  type SpotlightAppCommandEntry,
} from './spotlight-model';

interface MockProjectGroup {
  id: string;
  name: string;
  memberCount: number;
  active: boolean;
  canSend: boolean;
  revision: string;
}

interface MessageDraftRecord {
  draftId: string;
  invocationId: string;
  groupId: string;
  groupName: string;
  text: string;
  status: 'awaiting_confirmation' | 'confirmed_locally';
}

/**
 * Protocol-faithful Message App test double built strictly on `@swhi/system-sdk`
 * and `AppManifest.spotlightCommands`. Never sends real external messages.
 */
const MESSAGE_MANIFEST = defineWorkspaceApp({
  schemaVersion: 1,
  id: 'im.message',
  version: '1.0.0',
  name: '消息协作',
  description: '企业内部项目沟通与未读消息中心',
  aliases: ['消息', 'message', 'im'],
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
  capabilities: ['window:title', 'theme:read', 'navigation:receive', 'context:write'],
  spotlightCommands: [
    {
      id: 'view-unread',
      title: '查看未读消息',
      subtitle: '进入未读消息列表查看待处理会话',
      group: '消息',
      keywords: ['未读', 'unread', 'xiaoxi', '消息'],
      mode: 'navigate',
      route: '/unread',
      requiredPermission: 'im:message:read',
    },
  ],
  sdkVersion: { min: 1, max: 1 },
});

function makeMessageGrant(
  permissions: string[] = ['im:message:read', 'im:message:send'],
  enabled = true,
  capabilities: GrantedApp['grantedCapabilities'] = [
    'window:title',
    'theme:read',
    'navigation:receive',
    'context:write',
  ]
): GrantedApp {
  return {
    manifest: MESSAGE_MANIFEST,
    grantedCapabilities: capabilities,
    grantedPermissions: permissions,
    enabled,
    revision: 1,
  };
}

class MessageAppTestDouble {
  readonly groups = new Map<string, MockProjectGroup>([
    [
      'group-water-01',
      {
        id: 'group-water-01',
        name: '引江补汉工程项目群',
        memberCount: 18,
        active: true,
        canSend: true,
        revision: 'rev-1',
      },
    ],
    [
      'group-flood-02',
      {
        id: 'group-flood-02',
        name: '防汛应急调度群',
        memberCount: 12,
        active: true,
        canSend: true,
        revision: 'rev-1',
      },
    ],
  ]);

  currentRoute = '/';
  activeGroupId: string | null = null;
  readonly routeHistory: string[] = [];
  readonly pendingDrafts: MessageDraftRecord[] = [];
  readonly sentMessages: Array<{ groupId: string; text: string }> = [];
  readonly receivedInvocations: Array<unknown> = [];
  readonly cancelledInvocations: Array<{ invocationId: string; reason: string }> = [];

  client: WorkspaceClient | null = null;
  private unsubRoute: (() => void) | null = null;
  private unsubCommand: (() => void) | null = null;
  private unsubCancel: (() => void) | null = null;
  private draftSeq = 0;

  async mountOverPort(port: MessagePort, handshakeNonce: string): Promise<void> {
    const transport = createMessagePortTransport(port, { timeoutMs: 2000 });
    port.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: handshakeNonce,
      ok: true,
    });
    const client = await createWorkspaceClient({ transport, autoReady: true });
    this.client = client;

    const boot = await client.app.getBootInfo();
    this.currentRoute = boot.initialRoute;
    this.routeHistory.push(boot.initialRoute);

    this.unsubRoute = client.navigation.onOpenRoute((route) => {
      this.currentRoute = route;
      this.routeHistory.push(route);
    });

    this.unsubCancel = client.spotlight.onCancelCommand((evt) => {
      this.cancelledInvocations.push(evt);
    });

    this.unsubCommand = client.spotlight.onExecuteCommand(async (invocation) => {
      this.receivedInvocations.push(invocation);
      if (invocation.commandId !== 'send-group-message' || invocation.mode !== 'draft') {
        return {
          status: 'rejected',
          code: 'REJECTED',
          message: `不支持的命令：${invocation.commandId}`,
        };
      }
      const targetId = invocation.target?.id;
      const targetGroup = targetId ? this.groups.get(targetId) : undefined;
      if (!targetGroup || !targetGroup.active || !targetGroup.canSend) {
        return {
          status: 'rejected',
          code: 'TARGET_INVALID',
          message: `原目标群「${invocation.target?.label ?? '未知群聊'}」已失效或无发送权限，已阻止生成草稿`,
        };
      }
      // App owns authoritative business validation of target revision staleness
      if (invocation.target?.revision && invocation.target.revision !== targetGroup.revision) {
        return {
          status: 'rejected',
          code: 'TARGET_INVALID',
          message: `原目标群「${targetGroup.name}」版本已更新（${invocation.target.revision} -> ${targetGroup.revision}），请重新确认后再提交`,
        };
      }
      const text = invocation.input?.text?.trim() ?? '';
      if (!text) {
        return {
          status: 'rejected',
          code: 'INVALID_INPUT',
          message: '草稿内容不能为空',
        };
      }

      // IMPORTANT: Never silently send a real message — only stage draft for explicit App confirmation
      this.draftSeq += 1;
      this.pendingDrafts.push({
        draftId: `draft-${this.draftSeq}`,
        invocationId: invocation.invocationId,
        groupId: targetGroup.id,
        groupName: targetGroup.name,
        text,
        status: 'awaiting_confirmation',
      });
      this.activeGroupId = targetGroup.id;
      this.currentRoute = `/groups/${targetGroup.id}`;

      return {
        status: 'draft_ready',
        route: `/groups/${targetGroup.id}`,
        targetId: targetGroup.id,
        targetType: 'project-group',
        targetLabel: targetGroup.name,
        message: `已在「${targetGroup.name}」生成消息草稿，请确认后发送`,
      };
    });
  }

  async enterProjectGroup(
    groupId: string,
    targetPolicy: SpotlightTargetPolicy = 'lock-and-revalidate',
    options?: { omitRoute?: boolean; includeRevision?: boolean }
  ): Promise<void> {
    if (!this.client) throw new Error('MessageAppTestDouble is not mounted');
    const group = this.groups.get(groupId);
    if (!group) throw new Error(`Unknown group ${groupId}`);
    this.activeGroupId = group.id;
    this.currentRoute = `/groups/${group.id}`;
    await this.client.spotlight.setCommands([
      {
        id: 'send-group-message',
        title: '发送消息',
        subtitle: `向「${group.name}」撰写消息草稿`,
        group: '当前项目群',
        keywords: ['发送', '发消息', 'fasong', '群消息', group.name],
        mode: 'draft',
        ...(options?.omitRoute ? {} : { route: `/groups/${group.id}` }),
        requiredPermission: 'im:message:send',
        target: {
          id: group.id,
          type: 'project-group',
          label: group.name,
          subtitle: `项目群 · ${group.memberCount} 人`,
          ...(options?.includeRevision ? { revision: group.revision } : {}),
        },
        targetPolicy,
        input: {
          placeholder: `输入发送给「${group.name}」的消息草稿…`,
          submitLabel: '生成草稿并确认',
          maxLength: 500,
          required: true,
        },
      },
    ]);
  }

  async leaveGroupContext(): Promise<void> {
    if (!this.client) return;
    this.activeGroupId = null;
    await this.client.spotlight.setCommands([]);
  }

  invalidateGroup(groupId: string, reason: 'dissolved' | 'no-send-permission' = 'dissolved'): void {
    const group = this.groups.get(groupId);
    if (!group) return;
    if (reason === 'dissolved') {
      group.active = false;
    } else {
      group.canSend = false;
    }
  }

  unmount(): void {
    this.unsubRoute?.();
    this.unsubCommand?.();
    this.unsubCancel?.();
    this.client?.dispose();
    this.unsubRoute = null;
    this.unsubCommand = null;
    this.unsubCancel = null;
    this.client = null;
  }
}

interface MountedHarness {
  core: SystemCore;
  registry: SpotlightCommandRegistry;
  mountMessageInstance(
    windowId: string,
    instanceId: string,
    options?: { generation?: number }
  ): Promise<{
    app: MessageAppTestDouble;
    bridge: HostRpcBridge;
    /** Teardown bridge + clear windowCommands WITHOUT closing the window (simulates iframe reload). */
    teardownBridge: () => void;
    close: () => void;
  }>;
}

function searchEntries(
  core: SystemCore,
  query: string,
  registry?: SpotlightCommandRegistry
): SpotlightAppCommandEntry[] {
  const { dynamicEntries, staticEntries } = buildAppSpotlightCommandEntries(
    core.getState(),
    registry
  );
  const all = [...dynamicEntries, ...staticEntries];
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return all;
  return all.filter((entry) =>
    tokens.every((token) => entry.keywords.some((kw) => kw.toLowerCase().includes(token)))
  );
}

describe('Spotlight V1 Extension & Message Acceptance Scenarios', () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  function createHarness(grant: GrantedApp = makeMessageGrant()): MountedHarness {
    const core = createSystem();
    const registry = new SpotlightCommandRegistry();
    core.registerCatalog([grant]);

    return {
      core,
      registry,
      async mountMessageInstance(
        windowId: string,
        instanceId: string,
        options?: { generation?: number }
      ) {
        const grantedApp = core.getState().catalog['im.message']!;
        const generation = options?.generation ?? 1;
        const bridge = new HostRpcBridge({
          grantedApp,
          instanceId,
          windowId,
          generation,
          handlers: {
            getTheme: () => ({
              tokenVersion: 3,
              revision: 1,
              resolvedTheme: 'light',
              themeId: 'panda',
              accentColor: 'theme',
              material: 'liquid-glass',
              density: 'regular',
              immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
              reducedMotion: false,
              reducedTransparency: false,
              highContrast: false,
              fontScale: 'default',
              supportLevel: 'full',
            }),
            getUserSummary: () => ({
              id: '11111111-1111-4111-8111-111111111111',
              displayName: '测试工程师',
              login: 'engineer',
            }),
            getCurrentRoute: () => core.getState().windows[windowId]?.route ?? '/',
            onReady: () => {
              core.markAppReady(instanceId);
            },
            onHandshakeFailed: (code, msg) => {
              core.markAppFailed(instanceId, code, msg);
            },
            onSetTitle: (title) => {
              core.setWindowTitle(windowId, title);
            },
            onRequestClose: () => {
              core.closeWindow(windowId, { force: true });
            },
            onMinimize: () => {
              core.minimizeWindow(windowId);
            },
            onFocus: () => {
              core.focusWindow(windowId);
            },
            onSetDirty: (dirty) => {
              core.setWindowDirty(windowId, dirty);
            },
            onCreateNotification: vi.fn(async () => ({
              id: '22222222-2222-4222-8222-222222222222',
            })),
            onPublishContext: (context) => {
              core.publishContext(windowId, context);
            },
            onSetSpotlightCommands: (commands) => {
              core.setWindowCommands(windowId, commands);
            },
            onOpenSpotlight: () => {
              core.setOverlay('spotlight');
            },
          },
        });

        const ch = new MessageChannel();
        bridge.attachPortForTesting(ch.port1);

        const unregisterExec = registry.register(
          windowId,
          instanceId,
          generation,
          (invocation, execOpts) => bridge.invokeSpotlightCommand(invocation, execOpts),
          bridge.bridgeToken,
          {
            getConnectionState: () => bridge.getConnectionState(),
            waitForProbeSettlement: (waitOpts) => bridge.waitForProbeSettlement(waitOpts),
            deliverUnverifiedRoute: (route) =>
              bridge.sendEvent('navigation.openRoute', { route }, { allowUnverified: true }),
          }
        );
        const unsubRoute = core.events.on('window.routeChanged', (evt) => {
          if (evt.windowId === windowId) {
            bridge.sendEvent('navigation.openRoute', { route: evt.route });
          }
        });

        const app = new MessageAppTestDouble();
        await app.mountOverPort(ch.port2, bridge.nonce);

        let tornDown = false;
        const teardownBridge = () => {
          if (tornDown) return;
          tornDown = true;
          unsubRoute();
          unregisterExec();
          core.clearWindowCommands(windowId);
          app.unmount();
          bridge.dispose();
          ch.port2.close();
        };

        const close = () => {
          teardownBridge();
          if (core.getState().windows[windowId]) {
            core.closeWindow(windowId, { force: true });
          }
        };
        cleanups.push(close);
        return { app, bridge, teardownBridge, close };
      },
    };
  }

  it('Scenario 1: discovers static "查看未读消息" before Message launches, wakes app and routes to /unread; enforces read permission', async () => {
    const harness = createHarness(makeMessageGrant(['im:message:read', 'im:message:send']));
    const { core, registry } = harness;

    // Message App is NOT running yet
    expect(Object.keys(core.getState().instances)).toHaveLength(0);
    expect(Object.keys(core.getState().windows)).toHaveLength(0);

    // Discover via Spotlight search
    core.setOverlay('spotlight');
    const hits = searchEntries(core, '查看未读消息');
    expect(hits).toHaveLength(1);
    const entry = hits[0]!;
    expect(entry.source).toBe('manifest');
    expect(entry.mode).toBe('navigate');
    expect(entry.running).toBe(false);
    expect(entry.route).toBe('/unread');

    // Execute static command -> wakes up Message App with route '/unread' and closes Spotlight
    const outcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'manifest',
        appId: entry.appId,
        commandId: entry.commandId,
      },
    });
    expect(outcome).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    expect(core.getState().activeOverlay).toBe('none');

    const launchedWin = Object.values(core.getState().windows)[0];
    expect(launchedWin?.appId).toBe('im.message');
    expect(launchedWin?.route).toBe('/unread');

    // Mount the launched Message App instance -> boots directly onto /unread view
    const mounted = await harness.mountMessageInstance(launchedWin!.id, launchedWin!.instanceId);
    expect(mounted.app.currentRoute).toBe('/unread');
    expect(mounted.app.routeHistory).toEqual(['/unread']);

    // Permission check: without 'im:message:read', static command is neither discoverable nor executable
    const unauthorizedHarness = createHarness(makeMessageGrant([]));
    expect(searchEntries(unauthorizedHarness.core, '查看未读消息')).toEqual([]);
    const blocked = await executeSpotlightCommand({
      core: unauthorizedHarness.core,
      registry: unauthorizedHarness.registry,
      request: {
        source: 'manifest',
        appId: 'im.message',
        commandId: 'view-unread',
      },
    });
    expect(blocked).toMatchObject({ ok: false, code: 'PERMISSION_DENIED' });
  });

  it('Scenario 2: registers dynamic "发送消息" in project group context and hands off draft to Message for confirmation without silently sending', async () => {
    const harness = createHarness();
    const { core, registry } = harness;

    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const { app } = await harness.mountMessageInstance(
      launched.value.window.id,
      launched.value.instance.id
    );

    // Enter Project Group A -> Message dynamically registers "发送消息"
    await app.enterProjectGroup('group-water-01');
    core.setOverlay('spotlight');

    const hits = searchEntries(core, '发送消息');
    expect(hits).toHaveLength(1);
    const sendEntry = hits[0]!;
    expect(sendEntry.source).toBe('instance');
    expect(sendEntry.mode).toBe('draft');
    expect(sendEntry.target?.id).toBe('group-water-01');
    expect(sendEntry.target?.label).toBe('引江补汉工程项目群');

    // Enter Spotlight input session & submit draft content
    const session = createSpotlightInputSession(sendEntry);
    expect(session).not.toBeNull();
    expect(evaluateInputSessionStatus(core.getState(), session!).kind).toBe('ok');

    const outcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session!.appId,
        instanceId: session!.instanceId,
        windowId: session!.windowId,
        commandId: session!.commandId,
        mode: 'draft',
        lockedRoute: session!.lockedRoute,
        lockedRequiredPermission: session!.lockedRequiredPermission,
        lockedTarget: session!.lockedTarget,
        targetPolicy: session!.targetPolicy,
        inputText: '明天上午9点核对泵站图纸',
      },
    });

    expect(outcome).toMatchObject({
      ok: true,
      status: 'draft_ready',
      route: '/groups/group-water-01',
      targetLabel: '引江补汉工程项目群',
    });
    expect(core.getState().activeOverlay).toBe('none');
    expect(core.getState().focusedWindowId).toBe(launched.value.window.id);

    // Draft is staged for explicit confirmation; ZERO real/silent messages sent
    expect(app.sentMessages).toHaveLength(0);
    expect(app.pendingDrafts).toHaveLength(1);
    expect(app.pendingDrafts[0]).toMatchObject({
      groupId: 'group-water-01',
      groupName: '引江补汉工程项目群',
      text: '明天上午9点核对泵站图纸',
      status: 'awaiting_confirmation',
    });
  });

  it('Scenario 3: locks original group with warning on mid-input switch (never silently retargets) and blocks invalid target/permission/instance/context on re-validation', async () => {
    const harness = createHarness();
    const { core, registry } = harness;

    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const { app, close } = await harness.mountMessageInstance(
      launched.value.window.id,
      launched.value.instance.id
    );

    // Start composing draft in Group A
    await app.enterProjectGroup('group-water-01');
    core.setOverlay('spotlight');
    const sendEntry = searchEntries(core, '发送消息')[0]!;
    const session = createSpotlightInputSession(sendEntry)!;
    expect(session.lockedTarget?.id).toBe('group-water-01');

    // 3a. Switch active group to Group B while user is typing
    await app.enterProjectGroup('group-flood-02');
    const switchedStatus = evaluateInputSessionStatus(core.getState(), session);
    expect(switchedStatus.kind).toBe('target_switched');
    if (switchedStatus.kind === 'target_switched') {
      expect(switchedStatus.liveTarget.id).toBe('group-flood-02');
      expect(switchedStatus.message).toContain('防汛应急调度群');
      expect(switchedStatus.message).toContain('引江补汉工程项目群');
      expect(switchedStatus.message).toContain('不会静默改投新目标');
    }
    // Locked target MUST remain Group A
    expect(session.lockedTarget?.id).toBe('group-water-01');

    // Submitting while Group A is still valid routes draft to Group A, NEVER silently to Group B
    const lockedDelivery = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedRoute: session.lockedRoute,
        lockedRequiredPermission: session.lockedRequiredPermission,
        lockedTarget: session.lockedTarget,
        targetPolicy: session.targetPolicy,
        inputText: '仅发给原目标群的草稿',
      },
    });
    expect(lockedDelivery.ok).toBe(true);
    expect(app.pendingDrafts).toHaveLength(1);
    expect(app.pendingDrafts[0]?.groupId).toBe('group-water-01');
    expect(app.sentMessages).toHaveLength(0);

    // 3b. Original target becomes invalid (Group A dissolved) -> App re-validation rejects, Spotlight stays open
    core.setOverlay('spotlight');
    app.invalidateGroup('group-water-01', 'dissolved');
    const invalidTargetOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedRoute: session.lockedRoute,
        lockedRequiredPermission: session.lockedRequiredPermission,
        lockedTarget: session.lockedTarget,
        targetPolicy: session.targetPolicy,
        inputText: '原群已失效时的草稿',
      },
    });
    expect(invalidTargetOutcome).toMatchObject({
      ok: false,
      code: 'TARGET_INVALID',
    });
    expect(invalidTargetOutcome.ok ? '' : invalidTargetOutcome.message).toContain('引江补汉工程项目群');
    expect(core.getState().activeOverlay).toBe('spotlight');
    expect(app.pendingDrafts).toHaveLength(1); // No new draft created
    expect(app.sentMessages).toHaveLength(0);

    // 3c. Strict active-only targetPolicy -> Host blocks switched target directly
    await app.enterProjectGroup('group-flood-02', 'active-only');
    const strictBlocked = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        targetPolicy: 'active-only',
        inputText: '严格模式测试',
      },
    });
    expect(strictBlocked).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });

    // 3d. Context / dynamic command revoked (Message leaves all groups) -> Host blocks COMMAND_REVOKED
    await app.leaveGroupContext();
    expect(evaluateInputSessionStatus(core.getState(), session).kind).toBe('command_revoked');
    const revokedContextOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        inputText: '上下文撤销后提交',
      },
    });
    expect(revokedContextOutcome).toMatchObject({ ok: false, code: 'COMMAND_REVOKED' });

    // 3e. Permission revoked in catalog -> Host blocks PERMISSION_DENIED before touching App
    await app.enterProjectGroup('group-flood-02');
    const groupBSession = createSpotlightInputSession(searchEntries(core, '发送消息')[0]!)!;
    core.registerCatalog([makeMessageGrant(['im:message:read'])]); // remove im:message:send
    expect(evaluateInputSessionStatus(core.getState(), groupBSession).kind).toBe(
      'permission_revoked'
    );
    const permDenied = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: groupBSession.appId,
        instanceId: groupBSession.instanceId,
        windowId: groupBSession.windowId,
        commandId: groupBSession.commandId,
        mode: 'draft',
        lockedRequiredPermission: groupBSession.lockedRequiredPermission,
        lockedTarget: groupBSession.lockedTarget,
        inputText: '无权限提交',
      },
    });
    expect(permDenied).toMatchObject({ ok: false, code: 'PERMISSION_DENIED' });

    // 3f. Instance closed mid-composition -> Host blocks INSTANCE_CLOSED
    core.registerCatalog([makeMessageGrant(['im:message:read', 'im:message:send'])]);
    close();
    expect(evaluateInputSessionStatus(core.getState(), groupBSession).kind).toBe('instance_closed');
    const closedOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: groupBSession.appId,
        instanceId: groupBSession.instanceId,
        windowId: groupBSession.windowId,
        commandId: groupBSession.commandId,
        mode: 'draft',
        lockedTarget: groupBSession.lockedTarget,
        inputText: '实例关闭后提交',
      },
    });
    expect(closedOutcome).toMatchObject({ ok: false, code: 'INSTANCE_CLOSED' });
  });

  it('Scenario 4: clears instance dynamic commands upon closing Message while retaining static manifest entries', async () => {
    const harness = createHarness();
    const { core, registry } = harness;

    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const { app, close } = await harness.mountMessageInstance(
      launched.value.window.id,
      launched.value.instance.id
    );

    // While running: both dynamic "发送消息" and static "查看未读消息" are discoverable
    await app.enterProjectGroup('group-water-01');
    expect(searchEntries(core, '发送消息').map((e) => e.commandId)).toEqual(['send-group-message']);
    expect(searchEntries(core, '查看未读消息').map((e) => e.commandId)).toEqual(['view-unread']);

    // Close Message App
    close();

    // Dynamic commands are completely purged and cannot be searched or executed
    expect(core.getState().windowCommands[launched.value.window.id]).toBeUndefined();
    expect(searchEntries(core, '发送消息')).toEqual([]);
    const staleExec = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: 'im.message',
        instanceId: launched.value.instance.id,
        windowId: launched.value.window.id,
        commandId: 'send-group-message',
        mode: 'draft',
        lockedTarget: { id: 'group-water-01', type: 'project-group', label: '引江补汉工程项目群' },
        inputText: '关闭后尝试发送',
      },
    });
    expect(staleExec).toMatchObject({ ok: false, code: 'INSTANCE_CLOSED' });

    // Static manifest command remains discoverable and wakes up a fresh instance on /unread
    const staticHits = searchEntries(core, '查看未读消息');
    expect(staticHits).toHaveLength(1);
    expect(staticHits[0]?.source).toBe('manifest');
    expect(staticHits[0]?.running).toBe(false);

    const relaunchOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'manifest',
        appId: 'im.message',
        commandId: 'view-unread',
      },
    });
    expect(relaunchOutcome).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    const freshWin = Object.values(core.getState().windows)[0];
    expect(freshWin?.appId).toBe('im.message');
    expect(freshWin?.id).not.toBe(launched.value.window.id);
    expect(freshWin?.route).toBe('/unread');
  });

  // =========================================================================
  // Regression Tests for Architectural Review Findings (P1-1 ~ P1-5, P2-2 ~ P2-4)
  // =========================================================================

  it('P1-1: enforces unified UI/Core compatibility on strict policy, target.type, target presence, mode change, no route borrowing, and revision handoff', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;
    const { app } = await harness.mountMessageInstance(winId, instId);

    // 1. Start in Group A with `active-only`, switch to Group B with `lock-and-revalidate` -> MUST reject in BOTH UI & Core
    await app.enterProjectGroup('group-water-01', 'active-only');
    core.setOverlay('spotlight');
    const activeOnlySession = createSpotlightInputSession(
      searchEntries(core, '发送消息', registry)[0]!
    )!;
    await app.enterProjectGroup('group-flood-02', 'lock-and-revalidate');

    const uiStatusStrict = evaluateInputSessionStatus(core.getState(), activeOnlySession, registry);
    expect(uiStatusStrict.kind).toBe('target_switched');
    expect(uiStatusStrict.severity).toBe('danger');
    const coreStrict = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: activeOnlySession.appId,
        instanceId: activeOnlySession.instanceId,
        windowId: activeOnlySession.windowId,
        commandId: activeOnlySession.commandId,
        mode: activeOnlySession.mode,
        lockedRoute: activeOnlySession.lockedRoute,
        lockedRequiredPermission: activeOnlySession.lockedRequiredPermission,
        lockedTarget: activeOnlySession.lockedTarget,
        targetPolicy: activeOnlySession.targetPolicy,
        commandEpoch: activeOnlySession.commandEpoch,
        bridgeToken: activeOnlySession.bridgeToken,
        inputText: '严策略不允许切群后投递',
      },
    });
    expect(coreStrict).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(app.pendingDrafts).toHaveLength(0);

    // 2. Same target.id but changed target.type -> MUST reject in BOTH UI & Core
    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate');
    const typeSession = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    await app.client!.spotlight.setCommands([
      {
        id: 'send-group-message',
        title: '发送消息',
        mode: 'draft',
        requiredPermission: 'im:message:send',
        target: { id: 'group-water-01', type: 'direct-chat', label: '同名不同类型' },
      },
    ]);
    const uiStatusType = evaluateInputSessionStatus(core.getState(), typeSession, registry);
    expect(uiStatusType.severity).toBe('danger');
    const coreType = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: typeSession.appId,
        instanceId: typeSession.instanceId,
        windowId: typeSession.windowId,
        commandId: typeSession.commandId,
        mode: typeSession.mode,
        lockedTarget: typeSession.lockedTarget,
        targetPolicy: typeSession.targetPolicy,
        commandEpoch: typeSession.commandEpoch,
        bridgeToken: typeSession.bridgeToken,
        inputText: '类型不匹配测试',
      },
    });
    expect(coreType).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(app.pendingDrafts).toHaveLength(0);

    // 3. Started with NO target, later registered target B -> MUST reject in BOTH UI & Core
    await app.client!.spotlight.setCommands([
      {
        id: 'send-group-message',
        title: '发送消息',
        mode: 'draft',
        requiredPermission: 'im:message:send',
      },
    ]);
    const noTargetSession = createSpotlightInputSession(
      searchEntries(core, '发送消息', registry)[0]!
    )!;
    expect(noTargetSession.lockedTarget).toBeUndefined();
    await app.enterProjectGroup('group-flood-02', 'lock-and-revalidate');
    expect(evaluateInputSessionStatus(core.getState(), noTargetSession, registry).severity).toBe(
      'danger'
    );
    const corePresence = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: noTargetSession.appId,
        instanceId: noTargetSession.instanceId,
        windowId: noTargetSession.windowId,
        commandId: noTargetSession.commandId,
        mode: noTargetSession.mode,
        lockedTarget: noTargetSession.lockedTarget,
        targetPolicy: noTargetSession.targetPolicy,
        commandEpoch: noTargetSession.commandEpoch,
        bridgeToken: noTargetSession.bridgeToken,
        inputText: '无目标起点不应收到B',
      },
    });
    expect(corePresence).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(app.pendingDrafts).toHaveLength(0);

    // 4. Target A has NO route, Target B has `/groups/group-flood-02`:
    //    Executor MUST receive target=A and route=undefined (NEVER borrow B's route!).
    //    If App returns `draft_ready` with targetId=A and NO route, Host MUST NOT navigate to B!
    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate', { omitRoute: true });
    const noRouteSession = createSpotlightInputSession(
      searchEntries(core, '发送消息', registry)[0]!
    )!;
    expect(noRouteSession.lockedRoute).toBeUndefined();
    await app.enterProjectGroup('group-flood-02', 'lock-and-revalidate'); // B has route /groups/group-flood-02

    const capturedInvocations: Array<{ route?: string; target?: { id: string } }> = [];
    const restoreHandler = app.client!.spotlight.onExecuteCommand(async (inv) => {
      capturedInvocations.push({ route: inv.route, target: inv.target });
      return {
        status: 'draft_ready',
        targetId: inv.target?.id,
        targetType: inv.target?.type,
        targetLabel: inv.target?.label,
        // Intentionally omit route in receipt
      };
    });
    const routeBefore = core.getState().windows[winId]!.route;
    const noBorrowOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: noRouteSession.appId,
        instanceId: noRouteSession.instanceId,
        windowId: noRouteSession.windowId,
        commandId: noRouteSession.commandId,
        mode: noRouteSession.mode,
        lockedRoute: noRouteSession.lockedRoute,
        lockedRequiredPermission: noRouteSession.lockedRequiredPermission,
        lockedTarget: noRouteSession.lockedTarget,
        targetPolicy: noRouteSession.targetPolicy,
        commandEpoch: noRouteSession.commandEpoch,
        bridgeToken: noRouteSession.bridgeToken,
        inputText: '禁止借用B的路由',
      },
    });
    expect(noBorrowOutcome).toMatchObject({ ok: true, status: 'draft_ready', route: undefined });
    expect(capturedInvocations[0]?.target?.id).toBe('group-water-01');
    expect(capturedInvocations[0]?.route).toBeUndefined();
    expect(core.getState().windows[winId]!.route).toBe(routeBefore);
    expect(core.getState().windows[winId]!.route).not.toBe('/groups/group-flood-02');
    restoreHandler();

    // 5. Mode changes from `draft` to `navigate` on same commandId -> MUST reject in BOTH UI & Core
    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate');
    core.setOverlay('spotlight');
    const modeSession = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    await app.client!.spotlight.setCommands([
      {
        id: 'send-group-message',
        title: '改为跳转模式',
        mode: 'navigate',
        route: '/groups/group-water-01',
        requiredPermission: 'im:message:send',
        target: { id: 'group-water-01', type: 'project-group', label: '引江补汉工程项目群' },
      },
    ]);
    expect(evaluateInputSessionStatus(core.getState(), modeSession, registry).kind).toBe(
      'command_revoked'
    );
    const modeMismatch = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: modeSession.appId,
        instanceId: modeSession.instanceId,
        windowId: modeSession.windowId,
        commandId: modeSession.commandId,
        mode: 'draft',
        lockedTarget: modeSession.lockedTarget,
        commandEpoch: modeSession.commandEpoch,
        bridgeToken: modeSession.bridgeToken,
        inputText: '模式变更后不应投递',
      },
    });
    expect(modeMismatch).toMatchObject({ ok: false, code: 'COMMAND_REVOKED' });

    // 6. Revision ownership: Host forwards locked revision verbatim + liveTargetRevision; App rejects stale revision
    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate', { includeRevision: true });
    const revSession = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    expect(revSession.lockedTarget?.revision).toBe('rev-1');
    // App updates group revision to rev-2 while user is typing
    app.groups.get('group-water-01')!.revision = 'rev-2';
    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate', { includeRevision: true });
    const revOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: revSession.appId,
        instanceId: revSession.instanceId,
        windowId: revSession.windowId,
        commandId: revSession.commandId,
        mode: revSession.mode,
        lockedTarget: revSession.lockedTarget,
        commandEpoch: revSession.commandEpoch,
        bridgeToken: revSession.bridgeToken,
        inputText: '陈旧 revision 校验',
      },
    });
    // Because we overrode handler briefly earlier, re-mount or verify App-side revision check directly
    expect(revOutcome.ok).toBe(false);
    if (!revOutcome.ok) {
      expect(['TARGET_INVALID', 'HANDLER_NOT_REGISTERED']).toContain(revOutcome.code);
    }
  });

  it('P1-1b: forwards locked target.revision and liveTargetRevision so App rejects stale revision cleanly', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const { app } = await harness.mountMessageInstance(
      launched.value.window.id,
      launched.value.instance.id
    );

    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate', { includeRevision: true });
    const session = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    expect(session.lockedTarget?.revision).toBe('rev-1');

    // Group bumps revision on App side and updates dynamic command to rev-2
    app.groups.get('group-water-01')!.revision = 'rev-2';
    await app.enterProjectGroup('group-water-01', 'lock-and-revalidate', { includeRevision: true });

    const outcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: session.mode,
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '用旧版本提交',
      },
    });
    expect(outcome).toMatchObject({ ok: false, code: 'TARGET_INVALID' });
    expect(app.receivedInvocations[0]).toMatchObject({
      target: { id: 'group-water-01', revision: 'rev-1' },
      liveTargetRevision: 'rev-2',
    });
    expect(app.pendingDrafts).toHaveLength(0);
  });

  it('P1-2: invalidates old input session across same windowId/instanceId bridge reload and retryApp while allowing fresh Gen-2 registration', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;

    // Gen-1 bridge mounts and registers command
    const gen1 = await harness.mountMessageInstance(winId, instId, { generation: 1 });
    await gen1.app.enterProjectGroup('group-water-01');
    core.setOverlay('spotlight');
    const gen1Session = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    expect(gen1Session.bridgeToken).toBe(gen1.bridge.bridgeToken);

    // Reload: teardown Gen-1 bridge & clear commands, then mount Gen-2 reusing SAME windowId/instanceId (even same generation=1!)
    gen1.teardownBridge();
    const gen2 = await harness.mountMessageInstance(winId, instId, { generation: 1 });
    await gen2.app.enterProjectGroup('group-water-01');
    expect(gen2.bridge.bridgeToken).not.toBe(gen1.bridge.bridgeToken);

    // Gen-1 session MUST be immediately marked invalid and rejected without touching Gen-2
    expect(evaluateInputSessionStatus(core.getState(), gen1Session, registry).kind).toBe(
      'instance_closed'
    );
    const staleSubmit = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: gen1Session.appId,
        instanceId: gen1Session.instanceId,
        windowId: gen1Session.windowId,
        commandId: gen1Session.commandId,
        mode: gen1Session.mode,
        lockedTarget: gen1Session.lockedTarget,
        commandEpoch: gen1Session.commandEpoch,
        bridgeToken: gen1Session.bridgeToken,
        inputText: '第1代旧正文绝不能进入第2代',
      },
    });
    expect(staleSubmit).toMatchObject({ ok: false, code: 'INSTANCE_CLOSED' });
    expect(gen2.app.receivedInvocations).toHaveLength(0);
    expect(gen2.app.pendingDrafts).toHaveLength(0);

    // Fresh Gen-2 session works normally after reload
    const gen2Session = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    expect(evaluateInputSessionStatus(core.getState(), gen2Session, registry).kind).toBe('ok');
    const freshSubmit = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: gen2Session.appId,
        instanceId: gen2Session.instanceId,
        windowId: gen2Session.windowId,
        commandId: gen2Session.commandId,
        mode: gen2Session.mode,
        lockedTarget: gen2Session.lockedTarget,
        commandEpoch: gen2Session.commandEpoch,
        bridgeToken: gen2Session.bridgeToken,
        inputText: '第2代合法新草稿',
      },
    });
    expect(freshSubmit).toMatchObject({ ok: true, status: 'draft_ready' });
    expect(gen2.app.pendingDrafts).toHaveLength(1);

    // Fail + retryApp reusing same windowId/instanceId cannot revive gen2Session
    core.setOverlay('spotlight');
    core.markAppFailed(instId, 'TIMEOUT', 'simulated crash');
    gen2.teardownBridge();
    core.retryApp(instId);
    const gen3 = await harness.mountMessageInstance(winId, instId, { generation: 2 });
    await gen3.app.enterProjectGroup('group-water-01');
    const revivedOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: gen2Session.appId,
        instanceId: gen2Session.instanceId,
        windowId: gen2Session.windowId,
        commandId: gen2Session.commandId,
        mode: gen2Session.mode,
        lockedTarget: gen2Session.lockedTarget,
        commandEpoch: gen2Session.commandEpoch,
        bridgeToken: gen2Session.bridgeToken,
        inputText: '失败重试不能复活旧输入',
      },
    });
    expect(revivedOutcome).toMatchObject({ ok: false, code: 'INSTANCE_CLOSED' });
    expect(gen3.app.pendingDrafts).toHaveLength(0);
  });

  it('P1-3: aborts in-flight invocations on close/cancel and never clobbers launchpad or newer requests with delayed receipts', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;
    const { app } = await harness.mountMessageInstance(winId, instId);
    await app.enterProjectGroup('group-water-01');

    // Replace handler with controllable delayed promises
    const resolvers: Array<() => void> = [];
    app.client!.spotlight.onExecuteCommand(
      (inv) =>
        new Promise((resolve) => {
          resolvers.push(() =>
            resolve({
              status: 'draft_ready',
              route: '/groups/group-water-01',
              targetId: inv.target?.id,
              targetType: inv.target?.type,
              targetLabel: inv.target?.label,
            })
          );
        })
    );

    // 1. Start submit in Spotlight, synchronously switch overlay to `launchpad` -> delayed success MUST NOT clobber launchpad
    core.setOverlay('spotlight');
    const session = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    const pendingWithoutAbort = executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: session.mode,
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '延迟成功测试',
      },
    });

    await new Promise((r) => setTimeout(r, 20));
    core.setOverlay('launchpad');
    expect(core.getState().activeOverlay).toBe('launchpad');

    // Now delayed App receipt resolves
    resolvers.shift()?.();
    const lateOutcome = await pendingWithoutAbort;
    expect(lateOutcome).toMatchObject({ ok: false, code: 'REJECTED' });
    expect(core.getState().activeOverlay).toBe('launchpad');

    // 2. Abort via AbortSignal (simulating Back/Close) cancels Request 1 immediately and does not disturb Request 2
    core.setOverlay('spotlight');
    const ac1 = new AbortController();
    const req1 = executeSpotlightCommand({
      core,
      registry,
      signal: ac1.signal,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: session.mode,
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '旧请求1',
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    ac1.abort();
    expect(await req1).toMatchObject({ ok: false, code: 'REJECTED' });
    await new Promise((r) => setTimeout(r, 20));
    expect(app.cancelledInvocations.some((c) => c.reason === 'aborted')).toBe(true);

    // Start Request 2, then resolve stale Request 1 first (out-of-order!) -> Request 2 must still finish cleanly
    const req2 = executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: session.mode,
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '新请求2',
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    // Resolve stale req1 first, then req2
    resolvers.shift()?.();
    resolvers.shift()?.();
    expect(await req2).toMatchObject({
      ok: true,
      status: 'draft_ready',
      route: '/groups/group-water-01',
    });
  });

  it('P1-4: preserves legacy V0 spotlight.setCommands + spotlight.open across single & batch minimize while clearing on unload/close', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;
    const { app, close } = await harness.mountMessageInstance(winId, instId);

    // Register legacy V0 navigate command (no `mode`, no `target`)
    await app.client!.spotlight.setCommands([
      { id: 'legacy-overview', title: '消息总览', keywords: ['overview'], route: '/overview' },
    ]);
    await app.client!.spotlight.open();
    expect(core.getState().activeOverlay).toBe('spotlight');
    expect(core.getState().windowCommands[winId]).toHaveLength(1);

    // Single-window minimize (active -> idle, iframe stays mounted) MUST keep commands intact
    core.minimizeWindow(winId);
    expect(core.getState().windows[winId]?.runtimeState).toBe('idle');
    expect(core.getState().windowCommands[winId]).toHaveLength(1);

    // Restore without re-registering -> command still discoverable & executable
    core.restoreWindow(winId);
    const hitsAfterSingleMin = searchEntries(core, '消息总览', registry);
    expect(hitsAfterSingleMin).toHaveLength(1);

    // Batch minimizeAllWindows MUST also keep commands intact, and clicking restores + navigates
    core.minimizeAllWindows();
    expect(core.getState().windowCommands[winId]).toHaveLength(1);
    const legacyEntry = searchEntries(core, '消息总览', registry)[0]!;
    const navOutcome = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: legacyEntry.appId,
        instanceId: legacyEntry.instanceId!,
        windowId: legacyEntry.windowId!,
        commandId: legacyEntry.commandId,
        mode: 'navigate',
        lockedRoute: legacyEntry.route,
        commandEpoch: legacyEntry.commandEpoch,
        bridgeToken: legacyEntry.bridgeToken,
      },
    });
    expect(navOutcome).toMatchObject({ ok: true, status: 'accepted', route: '/overview' });
    expect(core.getState().windows[winId]?.mode).toBe('normal');
    await new Promise((r) => setTimeout(r, 20));
    expect(app.currentRoute).toBe('/overview');

    // Unload MUST clear commands
    core.unloadWindow(winId);
    expect(core.getState().windowCommands[winId]).toBeUndefined();
    expect(searchEntries(core, '消息总览', registry)).toEqual([]);

    // Re-register after restore, then close MUST clear commands
    core.restoreWindow(winId);
    core.setWindowCommands(winId, [{ id: 'legacy-overview', title: '消息总览', route: '/overview' }]);
    expect(core.getState().windowCommands[winId]).toHaveLength(1);
    close();
    expect(core.getState().windowCommands[winId]).toBeUndefined();
  });

  it('P1-5: re-dispatches explicit static route to singleton even when Host cached route matches, and retries failed singletons explicitly', async () => {
    const harness = createHarness();
    const { core, registry } = harness;

    // 1. Cold start via static command -> /unread
    const cold = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(cold).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    const win = Object.values(core.getState().windows)[0]!;
    const { app } = await harness.mountMessageInstance(win.id, win.instanceId);
    expect(app.currentRoute).toBe('/unread');
    expect(app.routeHistory).toEqual(['/unread']);

    // 2. App internally navigates to /groups/group-water-01 while Host still caches win.route === '/unread'
    await app.enterProjectGroup('group-water-01');
    expect(app.currentRoute).toBe('/groups/group-water-01');
    expect(core.getState().windows[win.id]?.route).toBe('/unread');

    // Selecting "查看未读消息" again MUST still dispatch navigation.openRoute('/unread') to the App!
    const repeat = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(repeat).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    await new Promise((r) => setTimeout(r, 25));
    expect(app.currentRoute).toBe('/unread');
    expect(app.routeHistory).toEqual(['/unread', '/unread']);

    // 3. Minimized singleton restores and dispatches /unread
    await app.enterProjectGroup('group-flood-02');
    core.minimizeWindow(win.id);
    const fromMin = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(fromMin).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    expect(core.getState().windows[win.id]?.mode).toBe('normal');
    await new Promise((r) => setTimeout(r, 25));
    expect(app.currentRoute).toBe('/unread');

    // 4. Unloaded singleton restores to loading with /unread
    core.unloadWindow(win.id);
    expect(core.getState().windows[win.id]?.runtimeState).toBe('unloaded');
    const fromUnload = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(fromUnload).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    expect(core.getState().windows[win.id]?.runtimeState).toBe('active');
    expect(core.getState().windows[win.id]?.status).toBe('loading');
    expect(core.getState().windows[win.id]?.route).toBe('/unread');

    // 5. Failed singleton MUST NOT fake `accepted` while staying `failed`: triggers retry recovery onto /unread
    core.markAppFailed(win.instanceId, 'TIMEOUT', 'handshake timed out');
    expect(core.getState().instances[win.instanceId]?.status).toBe('failed');
    expect(core.getState().windows[win.id]?.status).toBe('failed');
    const fromFailed = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(fromFailed).toMatchObject({ ok: true, status: 'retrying', route: '/unread' });
    expect(core.getState().instances[win.instanceId]?.status).toBe('starting');
    expect(core.getState().windows[win.id]?.status).toBe('loading');
    expect(core.getState().windows[win.id]?.route).toBe('/unread');

    // 6. Disconnected singleton (e.g. navigated to /non-sdk before 25s timeout: Core still `running`/`ready`,
    //    but bridge explicitly transitioned to `DISCONNECTED`) MUST NOT fake `accepted`!
    //    It triggers retryApp with target route `/unread` (when clean) so the iframe recovers immediately.
    core.markAppReady(win.instanceId);
    const disconnectedBridge = new HostRpcBridge({
      grantedApp: core.getState().catalog['im.message']!,
      instanceId: win.instanceId,
      windowId: win.id,
      generation: 99,
      initialState: 'DISCONNECTED',
      handlers: {
        getTheme: () => ({
          tokenVersion: 3,
          revision: 1,
          resolvedTheme: 'light',
          themeId: 'panda',
          accentColor: 'theme',
          material: 'liquid-glass',
          density: 'regular',
          immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
          reducedMotion: false,
          reducedTransparency: false,
          highContrast: false,
          fontScale: 'default',
          supportLevel: 'full',
        }),
        getUserSummary: () => null,
        getCurrentRoute: () => '/',
        onReady: () => {},
        onHandshakeFailed: () => {},
        onSetTitle: () => {},
        onRequestClose: () => {},
        onMinimize: () => {},
        onFocus: () => {},
        onSetDirty: () => {},
        onCreateNotification: async () => ({ id: '22222222-2222-4222-8222-222222222222' }),
        onPublishContext: () => {},
      },
    });
    expect(disconnectedBridge.getConnectionState()).toBe('DISCONNECTED');
    registry.register(
      win.id,
      win.instanceId,
      99,
      (inv, opts) => disconnectedBridge.invokeSpotlightCommand(inv, opts),
      disconnectedBridge.bridgeToken,
      {
        getConnectionState: () => disconnectedBridge.getConnectionState(),
        waitForProbeSettlement: (wOpts) => disconnectedBridge.waitForProbeSettlement(wOpts),
      }
    );
    const fromDisconnected = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(fromDisconnected).toMatchObject({ ok: true, status: 'retrying', route: '/unread' });
    expect(core.getState().instances[win.instanceId]?.status).toBe('starting');
    expect(core.getState().windows[win.id]?.status).toBe('loading');
    expect(core.getState().windows[win.id]?.route).toBe('/unread');
    disconnectedBridge.dispose();
  });

  it('P2-4: rejects draft receipts returning `accepted`, missing/mismatched `targetId`, missing/mismatched `targetType`, or partial identity on targetless commands without navigating', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;
    const { app } = await harness.mountMessageInstance(winId, instId);
    await app.enterProjectGroup('group-water-01');
    core.setOverlay('spotlight');

    const session = createSpotlightInputSession(searchEntries(core, '发送消息', registry)[0]!)!;
    const routeBefore = core.getState().windows[winId]!.route;

    // 1. Executor returns `accepted` + `/groups/group-flood-02` + targetLabel B -> MUST reject & NOT navigate
    let unsub = app.client!.spotlight.onExecuteCommand(async () => ({
      status: 'accepted',
      route: '/groups/group-flood-02',
      targetLabel: '防汛应急调度群',
    }));
    const acceptedRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '不应接受 accepted',
      },
    });
    expect(acceptedRes).toMatchObject({ ok: false, code: 'REJECTED' });
    expect(core.getState().windows[winId]!.route).toBe(routeBefore);
    expect(core.getState().activeOverlay).toBe('spotlight');
    unsub();

    // 2. Executor returns `draft_ready` with WRONG `targetId` -> MUST reject & NOT navigate
    unsub = app.client!.spotlight.onExecuteCommand(async () => ({
      status: 'draft_ready',
      route: '/groups/group-flood-02',
      targetId: 'group-flood-02',
      targetType: 'project-group',
      targetLabel: '防汛应急调度群',
    }));
    const wrongTargetRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '不应接受错目标回执',
      },
    });
    expect(wrongTargetRes).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(core.getState().windows[winId]!.route).toBe(routeBefore);
    expect(core.getState().activeOverlay).toBe('spotlight');
    unsub();

    // 3. Executor returns `draft_ready` with MISSING `targetId` -> MUST reject & NOT navigate
    unsub = app.client!.spotlight.onExecuteCommand(async () => ({
      status: 'draft_ready',
      route: '/groups/group-water-01',
      targetLabel: '引江补汉工程项目群',
    }));
    const missingTargetIdRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '缺少 targetId 应拒绝',
      },
    });
    expect(missingTargetIdRes).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(core.getState().activeOverlay).toBe('spotlight');
    unsub();

    // 3b. Executor returns `draft_ready` with matching `targetId` but MISSING `targetType` and route `/other-kind/same-id` ->
    //     MUST reject & NOT navigate!
    unsub = app.client!.spotlight.onExecuteCommand(async () => ({
      status: 'draft_ready',
      route: '/other-kind/same-id',
      targetId: 'group-water-01',
      targetLabel: '引江补汉工程项目群',
    }));
    const missingTargetTypeRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '缺少 targetType 必须拒绝',
      },
    });
    expect(missingTargetTypeRes).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(core.getState().windows[winId]!.route).toBe(routeBefore);
    expect(core.getState().activeOverlay).toBe('spotlight');
    unsub();

    // 3c. Executor returns `draft_ready` with matching `targetId` but WRONG `targetType` -> MUST reject & NOT navigate!
    unsub = app.client!.spotlight.onExecuteCommand(async () => ({
      status: 'draft_ready',
      route: '/other-kind/same-id',
      targetId: 'group-water-01',
      targetType: 'direct-chat',
      targetLabel: '引江补汉工程项目群',
    }));
    const wrongTargetTypeRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '错误 targetType 必须拒绝',
      },
    });
    expect(wrongTargetTypeRes).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(core.getState().windows[winId]!.route).toBe(routeBefore);
    expect(core.getState().activeOverlay).toBe('spotlight');
    unsub();

    // 4. Executor returns `draft_ready` + matching `targetId` & `targetType` -> MUST pass & navigate
    unsub = app.client!.spotlight.onExecuteCommand(async (inv) => ({
      status: 'draft_ready',
      route: '/groups/group-water-01',
      targetId: inv.target?.id,
      targetType: inv.target?.type,
      targetLabel: inv.target?.label,
    }));
    const validRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: session.appId,
        instanceId: session.instanceId,
        windowId: session.windowId,
        commandId: session.commandId,
        mode: 'draft',
        lockedTarget: session.lockedTarget,
        commandEpoch: session.commandEpoch,
        bridgeToken: session.bridgeToken,
        inputText: '合法回执放行',
      },
    });
    expect(validRes).toMatchObject({
      ok: true,
      status: 'draft_ready',
      route: '/groups/group-water-01',
      targetLabel: '引江补汉工程项目群',
    });
    expect(core.getState().windows[winId]!.route).toBe('/groups/group-water-01');
    expect(core.getState().activeOverlay).toBe('none');
    unsub();

    // 5. Targetless draft command whose receipt carries partial/spurious identity (`targetType` only or `targetId` only) -> MUST reject!
    await app.client!.spotlight.setCommands([
      {
        id: 'quick-note',
        title: '快速备忘',
        mode: 'draft',
        requiredPermission: 'im:message:send',
      },
    ]);
    core.setOverlay('spotlight');
    const targetlessSession = createSpotlightInputSession(
      searchEntries(core, '快速备忘', registry)[0]!
    )!;
    expect(targetlessSession.lockedTarget).toBeUndefined();
    const routeBeforeTargetless = core.getState().windows[winId]!.route;

    unsub = app.client!.spotlight.onExecuteCommand(async () => ({
      status: 'draft_ready',
      route: '/notes/hijack',
      targetType: 'project-group',
    }));
    const partialTargetTypeRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: targetlessSession.appId,
        instanceId: targetlessSession.instanceId,
        windowId: targetlessSession.windowId,
        commandId: targetlessSession.commandId,
        mode: 'draft',
        commandEpoch: targetlessSession.commandEpoch,
        bridgeToken: targetlessSession.bridgeToken,
        inputText: '无目标回执带 targetType 应拒绝',
      },
    });
    expect(partialTargetTypeRes).toMatchObject({ ok: false, code: 'TARGET_CHANGED' });
    expect(core.getState().windows[winId]!.route).toBe(routeBeforeTargetless);
    expect(core.getState().activeOverlay).toBe('spotlight');
    unsub();
  });

  it('Round-3 counterexamples (Probes G, L, P/I, D, B/N & dirty protection): state-machine dispatch, pre-delivery final validation, and dirty guard', async () => {
    const harness = createHarness();
    const { core, registry } = harness;
    const launched = core.launchApp('im.message');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;
    const grantedApp = core.getState().catalog['im.message']!;

    // Probe G: STARTING singleton NEVER calls retryApp (mountVersion stays 0) and queues target route
    const startingBridge = new HostRpcBridge({
      grantedApp,
      instanceId: instId,
      windowId: winId,
      generation: 1,
      initialState: 'STARTING',
      handlers: {
        getTheme: () => ({
          tokenVersion: 3,
          revision: 1,
          resolvedTheme: 'light',
          themeId: 'panda',
          accentColor: 'theme',
          material: 'liquid-glass',
          density: 'regular',
          immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
          reducedMotion: false,
          reducedTransparency: false,
          highContrast: false,
          fontScale: 'default',
          supportLevel: 'full',
        }),
        getUserSummary: () => null,
        getCurrentRoute: () => core.getState().windows[winId]?.route ?? '/',
        onReady: () => core.markAppReady(instId),
        onHandshakeFailed: () => {},
        onSetTitle: () => {},
        onRequestClose: () => {},
        onMinimize: () => {},
        onFocus: () => {},
        onSetDirty: (d) => core.setWindowDirty(winId, d),
        onCreateNotification: async () => ({ id: '22222222-2222-4222-8222-222222222222' }),
        onPublishContext: () => {},
        onSetSpotlightCommands: (cmds) => core.setWindowCommands(winId, cmds),
      },
    });
    const unsubStartingRoute = core.events.on('window.routeChanged', (evt) => {
      if (evt.windowId === winId) startingBridge.sendEvent('navigation.openRoute', { route: evt.route });
    });
    registry.register(
      winId,
      instId,
      1,
      (inv, opts) => startingBridge.invokeSpotlightCommand(inv, opts),
      startingBridge.bridgeToken,
      {
        getConnectionState: () => startingBridge.getConnectionState(),
        waitForProbeSettlement: (opts) => startingBridge.waitForProbeSettlement(opts),
      }
    );

    const g1 = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    const g2 = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(g1).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    expect(g2).toMatchObject({ ok: true, status: 'accepted', route: '/unread' });
    expect(core.getState().windows[winId]?.mountVersion).toBe(0);
    unsubStartingRoute();
    startingBridge.dispose();

    // Probe P & I: command revoked during PROBING wait -> final synchronous validation blocks delivery (0 executions!)
    const probeHandlers = {
      getTheme: () => ({
        tokenVersion: 3,
        revision: 1,
        resolvedTheme: 'light' as const,
        themeId: 'panda' as const,
        accentColor: 'theme' as const,
        material: 'liquid-glass' as const,
        density: 'regular' as const,
        immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
        reducedMotion: false,
        reducedTransparency: false,
        highContrast: false,
        fontScale: 'default' as const,
        supportLevel: 'full' as const,
      }),
      getUserSummary: () => null,
      getCurrentRoute: () => core.getState().windows[winId]?.route ?? '/',
      onReady: () => core.markAppReady(instId),
      onHandshakeFailed: () => {},
      onSetTitle: () => {},
      onRequestClose: () => {},
      onMinimize: () => {},
      onFocus: () => {},
      onSetDirty: (d: boolean) => core.setWindowDirty(winId, d),
      onCreateNotification: async () => ({ id: '22222222-2222-4222-8222-222222222222' }),
      onPublishContext: () => {},
      onSetSpotlightCommands: (cmds: Parameters<typeof core.setWindowCommands>[1]) => {
        core.setWindowCommands(winId, cmds);
      },
    };
    const liveBridge = new HostRpcBridge({
      grantedApp,
      instanceId: instId,
      windowId: winId,
      generation: 2,
      handlers: probeHandlers,
    });
    const ch = new MessageChannel();
    liveBridge.attachPortForTesting(ch.port1);
    const executedInputs: string[] = [];
    let pendingProbeId: string | null = null;
    ch.port2.onmessage = (e: MessageEvent) => {
      const msg = e.data as {
        kind?: string;
        probeId?: string;
        event?: string;
        payload?: { input?: { text?: string } };
      };
      if (msg.kind === 'ping' && msg.probeId) {
        pendingProbeId = msg.probeId;
      }
      if (msg.kind === 'event' && msg.event === 'spotlight.executeCommand') {
        executedInputs.push(msg.payload?.input?.text ?? '');
      }
    };
    ch.port2.start?.();
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: liveBridge.nonce,
      ok: true,
      supportsLivenessPing: true,
    });
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'r-ready-p',
      method: 'app.ready',
    });
    await new Promise((r) => setTimeout(r, 20));
    core.setWindowCommands(winId, [
      { id: 'draft-p', title: '无目标草稿', mode: 'draft' },
      { id: 'nav-d', title: '动态导航', mode: 'navigate', route: '/target' },
    ]);
    registry.register(
      winId,
      instId,
      2,
      (inv, opts) => liveBridge.invokeSpotlightCommand(inv, opts),
      liveBridge.bridgeToken,
      {
        getConnectionState: () => liveBridge.getConnectionState(),
        waitForProbeSettlement: (opts) => liveBridge.waitForProbeSettlement(opts),
        deliverUnverifiedRoute: (route) =>
          liveBridge.sendEvent('navigation.openRoute', { route }, { allowUnverified: true }),
      }
    );

    // Start PROBING, submit draft during PROBING, revoke command BEFORE pong arrives
    core.setOverlay('spotlight');
    void liveBridge.startLivenessProbe({ initialTimeoutMs: 250, confirmTimeoutMs: 400 });
    expect(liveBridge.getConnectionState()).toBe('PROBING');

    const probePPromise = executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: 'im.message',
        instanceId: instId,
        windowId: winId,
        commandId: 'draft-p',
        mode: 'draft',
        bridgeToken: liveBridge.bridgeToken,
        commandEpoch: core.getState().windowCommandEpochs?.[winId] ?? 0,
        inputText: '旧输入',
      },
    });

    await new Promise((r) => setTimeout(r, 25));
    // Revoke commands before pong arrives (simulating Probe P/I withdrawal ACK -> pong)
    core.setWindowCommands(winId, []);
    expect(pendingProbeId).toBeTruthy();
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'pong',
      probeId: pendingProbeId,
    });

    const probePRes = await probePPromise;
    expect(probePRes).toMatchObject({ ok: false, code: 'COMMAND_REVOKED' });
    await new Promise((r) => setTimeout(r, 25));
    expect(executedInputs).toEqual([]); // STRICTLY 0 deliveries!

    // Probe D: dynamic navigate during PROBING when port never replies -> fails without closing Spotlight
    core.setWindowCommands(winId, [{ id: 'nav-d', title: '动态导航', mode: 'navigate', route: '/target' }]);
    core.setOverlay('spotlight');
    void liveBridge.startLivenessProbe({ initialTimeoutMs: 60, confirmTimeoutMs: 200 });
    const probeDRes = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'instance',
        appId: 'im.message',
        instanceId: instId,
        windowId: winId,
        commandId: 'nav-d',
        mode: 'navigate',
        lockedRoute: '/target',
        bridgeToken: liveBridge.bridgeToken,
        commandEpoch: core.getState().windowCommandEpochs?.[winId] ?? 0,
      },
    });
    expect(probeDRes).toMatchObject({ ok: false, code: 'INSTANCE_UNAVAILABLE' });
    expect(core.getState().activeOverlay).toBe('spotlight');

    // Probe L + dirty protection: DISCONNECTED dirty window MUST NOT silently reload!
    liveBridge.markDisconnected();
    core.setWindowDirty(winId, true);
    const dirtyBlocked = await executeSpotlightCommand({
      core,
      registry,
      request: { source: 'manifest', appId: 'im.message', commandId: 'view-unread' },
    });
    expect(dirtyBlocked).toMatchObject({
      ok: false,
      code: 'DIRTY_CONFIRMATION_REQUIRED',
      recovery: { kind: 'dirty_reload', dirty: true },
    });
    expect(core.getState().windows[winId]?.mountVersion).toBe(0);
    expect(core.getState().windows[winId]?.dirty).toBe(true);

    // Explicit allowDirtyReload: true succeeds and increments mountVersion
    const dirtyConfirmed = await executeSpotlightCommand({
      core,
      registry,
      request: {
        source: 'manifest',
        appId: 'im.message',
        commandId: 'view-unread',
        allowDirtyReload: true,
      },
    });
    expect(dirtyConfirmed).toMatchObject({ ok: true, status: 'retrying', route: '/unread' });
    expect(core.getState().windows[winId]?.mountVersion).toBe(1);
    expect(core.getState().windows[winId]?.dirty).toBe(false);

    liveBridge.dispose();
    ch.port2.close();
  });
});
