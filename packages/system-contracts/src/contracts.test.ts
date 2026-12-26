import { describe, expect, it } from 'vitest';
import {
  AdminUpsertAppRequestSchema,
  ALLOWED_FILE_ACTION_APP_IDS,
  ApiErrorEnvelopeSchema,
  AppCapabilitySchema,
  AppManifestSchema,
  BusinessSessionUpstreamTokenRequestSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  FileRefSchema,
  FileRevisionSchema,
  FILES_PICK_MAX_ITEMS,
  FILES_PICK_TIMEOUT_MS,
  FilesIntentCancelPayloadSchema,
  FilesIntentResolvePayloadSchema,
  FilesOpenPayloadSchema,
  FilesPickInputSchema,
  FilesPickResultSchema,
  FilesPickSubmissionResultSchema,
  FilesPreviewPayloadSchema,
  FilesRevealPayloadSchema,
  isAllowedFileActionAppId,
  PinnedFileRefSchema,
  RedeemLaunchTicketRequestSchema,
  RpcMethodSchema,
  SafeRelativeRouteSchema,
  RpcRequestEnvelopeSchema,
  RPC_PROTOCOL,
  RPC_VERSION,
  SetSpotlightCommandsPayloadSchema,
  SpotlightCancelCommandEventSchema,
  SpotlightCommandItemSchema,
  SpotlightCommandResultPayloadSchema,
  SpotlightExecuteCommandEventSchema,
  SpotlightRegisteredCommandItemSchema,
  type SpotlightCommandItem,
  TodoItemSchema,
  UserPreferencesSchema,
  WIDGET_GRID_CELL_SIZE,
  WIDGET_GRID_GAP,
  WorkspaceContextRefSchema,
  getWidgetPixelSize,
  parseWidgetConfigParam,
} from './index.js';

describe('@swhi/system-contracts', () => {
  const validManifest = {
    schemaVersion: 1 as const,
    id: 'example.sdk-test',
    version: '0.1.0',
    name: 'SDK 验证应用',
    description: '开发测试专用',
    icon: 'icon:terminal',
    category: 'testing' as const,
    entry: 'http://127.0.0.1:5174/',
    allowedOrigins: ['http://127.0.0.1:5174'],
    defaultRoute: '/',
    window: { defaultMode: 'normal' as const, minWidth: 480, minHeight: 320, singleton: true },
    capabilities: ['window:title' as const, 'theme:read' as const],
    sdkVersion: { min: 1, max: 1 },
  };

  it('accepts a valid AppManifest', () => {
    const parsed = AppManifestSchema.parse(validManifest);
    expect(parsed.id).toBe('example.sdk-test');
    expect(parsed.window.resizable).toBe(true);
  });

  it('accepts a namespaced widget at the maximum app and local ID lengths', () => {
    const appId = 'a'.repeat(64);
    const widgetId = `${appId}.${'w'.repeat(64)}`;
    const widget = {
      id: widgetId,
      title: '项目数',
      rendererKind: 'metric',
      allowedSizes: ['sm'],
      defaultSize: 'sm',
      dataProviderKey: 'project-count',
    };
    expect(AdminUpsertAppRequestSchema.safeParse({
      manifest: { ...validManifest, id: appId, widgets: [widget] },
    }).success).toBe(true);
    expect(UserPreferencesSchema.safeParse({
      widgets: { items: [{ instanceId: 'some-widget', widgetId, order: 0 }] },
    }).success).toBe(true);
  });

  it('rejects manifest whose entry origin is not in allowedOrigins', () => {
    const res = AppManifestSchema.safeParse({
      ...validManifest,
      entry: 'https://evil.example.com/',
    });
    expect(res.success).toBe(false);
  });

  it('rejects unsafe schemes, open redirects, and path traversal in routes', () => {
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<h1>x</h1>',
      '//evil.example.com/path',
      '/../etc/passwd',
      'http://evil.example.com',
      '/ok\nInjected',
    ]) {
      expect(SafeRelativeRouteSchema.safeParse(bad).success).toBe(false);
    }
    expect(SafeRelativeRouteSchema.safeParse('/projects/123?tab=overview').success).toBe(true);
  });

  it('validates RPC request envelope strictly', () => {
    const ok = RpcRequestEnvelopeSchema.safeParse({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'req-1',
      method: 'window.setTitle',
      payload: { title: '测试标题' },
    });
    expect(ok.success).toBe(true);

    const bad = RpcRequestEnvelopeSchema.safeParse({
      protocol: 'wrong',
      version: 1,
      kind: 'request',
      requestId: 'req-1',
      method: 'window.setTitle',
    });
    expect(bad.success).toBe(false);
  });

  it('provides safe default UserPreferences', () => {
    const prefs = UserPreferencesSchema.parse({});
    expect(prefs.theme).toBe('dark');
    expect(prefs.dock.position).toBe('bottom');
    expect(prefs.widgets.items.length).toBeGreaterThan(0);
  });

  it('bounds WorkspaceContextRef attributes', () => {
    expect(
      WorkspaceContextRefSchema.safeParse({
        type: 'example.record',
        id: 'rec-1',
        label: '测试记录',
      }).success
    ).toBe(true);
    const tooMany: Record<string, string> = {};
    for (let i = 0; i < 15; i++) tooMany[`k${i}`] = 'v';
    expect(
      WorkspaceContextRefSchema.safeParse({
        type: 'example.record',
        id: 'rec-1',
        attributes: tooMany,
      }).success
    ).toBe(false);
  });

  it('enforces explicit AppTrustMode and sandbox compatibility invariants (P0-03)', () => {
    const parsed = AppManifestSchema.parse(validManifest);
    expect(parsed.trustMode).toBe('trusted_internal');
    expect(parsed.sandbox.allowSameOrigin).toBe(true);

    // Contradictory: trusted_internal with opaque sandbox (allowSameOrigin: false) MUST fail
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'trusted_internal',
        sandbox: { allowSameOrigin: false, allowForms: true },
      }).success
    ).toBe(false);

    // restricted_external cannot declare capabilities or allowSameOrigin
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'restricted_external',
        sandbox: { allowSameOrigin: false, allowForms: true },
        capabilities: ['theme:read'],
      }).success
    ).toBe(false);
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'restricted_external',
        sandbox: { allowSameOrigin: false, allowForms: true },
        capabilities: [],
      }).success
    ).toBe(true);

    // external_link cannot declare SDK capabilities
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'external_link',
        capabilities: ['window:title'],
      }).success
    ).toBe(false);
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'external_link',
        capabilities: [],
      }).success
    ).toBe(true);
  });

  it('allowFileActions dual-point whitelist accepts files.workspace only', () => {
    expect(isAllowedFileActionAppId('files.workspace')).toBe(true);
    expect(isAllowedFileActionAppId('example.sdk-test')).toBe(false);
    expect(ALLOWED_FILE_ACTION_APP_IDS.has('files.workspace')).toBe(true);
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        id: 'files.workspace',
        entry: 'http://127.0.0.1:5175/',
        allowedOrigins: ['http://127.0.0.1:5175'],
        sandbox: { allowSameOrigin: true, allowForms: true, allowFileActions: true },
      }).success
    ).toBe(true);
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        sandbox: { allowSameOrigin: true, allowForms: true, allowFileActions: true },
      }).success
    ).toBe(false);
  });

  it('validates launch ticket and unified TodoProvider contracts (P0-02, P1-03)', () => {
    expect(
      RedeemLaunchTicketRequestSchema.safeParse({
        ticket: 'a'.repeat(48),
        appId: 'example.sdk-test',
        audienceOrigin: 'https://production.apps.example.internal',
      }).success
    ).toBe(true);

    expect(
      TodoItemSchema.safeParse({
        id: 'todo-1',
        providerId: 'production.management',
        appId: 'production.management',
        externalId: 'TASK-1024',
        title: '校审图纸批次 #12',
        status: 'pending',
        priority: 'high',
        sourceLabel: '生产项目管理',
        deepLink: { appId: 'production.management', route: '/projects/p1/tasks/1024' },
        updatedAt: new Date().toISOString(),
      }).success
    ).toBe(true);

    // Unsafe deepLink route in Todo must be rejected
    expect(
      TodoItemSchema.safeParse({
        id: 'todo-bad',
        providerId: 'production.management',
        appId: 'production.management',
        externalId: 'TASK-999',
        title: '非法跳转',
        status: 'pending',
        sourceLabel: '生产项目管理',
        deepLink: { appId: 'production.management', route: '//evil.example.com/phish' },
        updatedAt: new Date().toISOString(),
      }).success
    ).toBe(false);
  });

  it('validates Spotlight V1 static manifest commands and backward-compatible dynamic commands', () => {
    // Manifest with static spotlightCommands
    const manifestWithSpotlight = AppManifestSchema.safeParse({
      ...validManifest,
      spotlightCommands: [
        {
          id: 'view-unread',
          title: '查看未读消息',
          subtitle: '进入未读视图',
          group: '消息',
          keywords: ['未读', 'unread'],
          route: '/unread',
          requiredPermission: 'im:message:read',
        },
      ],
    });
    expect(manifestWithSpotlight.success).toBe(true);

    // Duplicate static command IDs rejected
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        spotlightCommands: [
          { id: 'dup', title: 'A', route: '/a' },
          { id: 'dup', title: 'B', route: '/b' },
        ],
      }).success
    ).toBe(false);

    // external_link and restricted_external cannot declare spotlightCommands
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'external_link',
        capabilities: [],
        spotlightCommands: [{ id: 'open', title: '打开', route: '/open' }],
      }).success
    ).toBe(false);

    // Backward-compatible V0 TypeScript signature: `(x: SpotlightCommandItem): string => x.route`
    const extractLegacyRoute = (x: SpotlightCommandItem): string => x.route;
    const parsedLegacyNav = SpotlightCommandItemSchema.parse({
      id: 'nav-1',
      title: '项目空间',
      route: '/projects',
    });
    expect(extractLegacyRoute(parsedLegacyNav)).toBe('/projects');

    // Navigate command without route rejected
    expect(
      SpotlightCommandItemSchema.safeParse({
        id: 'nav-bad',
        title: '缺少路由',
      }).success
    ).toBe(false);

    // Draft dynamic command with target & input spec validates under SpotlightRegisteredCommandItemSchema
    expect(
      SpotlightRegisteredCommandItemSchema.safeParse({
        id: 'send-draft',
        title: '发送消息',
        mode: 'draft',
        requiredPermission: 'im:message:send',
        target: { id: 'group-1', type: 'project-group', label: '项目一群' },
        input: { placeholder: '输入草稿内容…', submitLabel: '生成草稿', maxLength: 500 },
      }).success
    ).toBe(true);

    // Legacy V0 navigate-only duplicate-ID batch is accepted and deterministically deduplicated (last entry wins)
    const legacyDupBatch = SetSpotlightCommandsPayloadSchema.safeParse({
      commands: [
        { id: 'same', title: 'A', route: '/a' },
        { id: 'same', title: 'B', route: '/b' },
      ],
    });
    expect(legacyDupBatch.success).toBe(true);
    if (legacyDupBatch.success) {
      expect(legacyDupBatch.data.commands).toHaveLength(1);
      expect(legacyDupBatch.data.commands[0]).toMatchObject({ id: 'same', title: 'B', route: '/b' });
    }

    // V1 draft / target-bound duplicate command IDs are strictly rejected
    expect(
      SetSpotlightCommandsPayloadSchema.safeParse({
        commands: [
          { id: 'same-draft', title: 'A', mode: 'draft' },
          { id: 'same-draft', title: 'B', mode: 'draft' },
        ],
      }).success
    ).toBe(false);
    expect(
      SetSpotlightCommandsPayloadSchema.safeParse({
        commands: [
          { id: 'mixed-dup', title: 'A', route: '/a' },
          { id: 'mixed-dup', title: 'B', mode: 'draft' },
        ],
      }).success
    ).toBe(false);

    // Execution event, cancel notice, & verifiable target result schemas
    expect(
      SpotlightExecuteCommandEventSchema.safeParse({
        invocationId: 'spot-1234',
        commandId: 'send-draft',
        mode: 'draft',
        input: { text: '测试草稿' },
        target: { id: 'group-1', type: 'project-group', label: '项目一群', revision: 'rev-1' },
        liveTargetRevision: 'rev-2',
      }).success
    ).toBe(true);
    expect(
      SpotlightCancelCommandEventSchema.safeParse({
        invocationId: 'spot-1234',
        reason: 'aborted',
      }).success
    ).toBe(true);
    expect(
      SpotlightCommandResultPayloadSchema.safeParse({
        invocationId: 'spot-1234',
        status: 'draft_ready',
        route: '/groups/group-1',
        targetId: 'group-1',
        targetType: 'project-group',
        targetLabel: '项目一群',
      }).success
    ).toBe(true);
  });

  it('validates ADR-023 internal business-session upstream-token bridge contracts', () => {
    expect(
      BusinessSessionUpstreamTokenRequestSchema.safeParse({
        businessSessionId: '22222222-2222-4222-8222-222222222222',
      }).success
    ).toBe(true);
    expect(
      BusinessSessionUpstreamTokenRequestSchema.safeParse({
        businessSessionId: 'not-a-uuid',
      }).success
    ).toBe(false);

    expect(
      BusinessSessionUpstreamTokenResponseSchema.safeParse({
        accessToken: 'enterprise-token-value',
        expiresAt: new Date().toISOString(),
        enterpriseRealm: 'enterprise:abc123',
      }).success
    ).toBe(true);
    expect(
      BusinessSessionUpstreamTokenResponseSchema.safeParse({
        accessToken: '',
        expiresAt: new Date().toISOString(),
        enterpriseRealm: 'enterprise:abc123',
      }).success
    ).toBe(false);
  });

  it('validates cross-app files intent schemas, capabilities, RPC methods, and ApiErrorEnvelope retryable', () => {
    expect(FILES_PICK_TIMEOUT_MS).toBe(600_000);
    expect(FILES_PICK_MAX_ITEMS).toBe(20);

    // Capabilities: files:* allowed, resource:* forbidden
    for (const cap of ['files:pick', 'files:open', 'files:preview', 'files:reveal'] as const) {
      expect(AppCapabilitySchema.safeParse(cap).success).toBe(true);
    }
    expect(AppCapabilitySchema.safeParse('resource:pick').success).toBe(false);
    expect(AppCapabilitySchema.safeParse('resource:open').success).toBe(false);

    // RPC methods
    for (const method of [
      'files.pick',
      'files.open',
      'files.preview',
      'files.reveal',
      'files.intent.resolve',
      'files.intent.cancel',
    ] as const) {
      expect(RpcMethodSchema.safeParse(method).success).toBe(true);
    }

    const resourceId = '11111111-1111-4111-8111-111111111111';
    const versionId = '22222222-2222-4222-8222-222222222222';
    const latestRef = { v: 1 as const, resourceId, revision: { mode: 'latest' as const } };
    const pinnedRef = { v: 1 as const, resourceId, revision: { mode: 'pinned' as const, versionId } };

    expect(FileRevisionSchema.safeParse({ mode: 'latest' }).success).toBe(true);
    expect(FileRevisionSchema.safeParse({ mode: 'pinned', versionId }).success).toBe(true);
    expect(FileRevisionSchema.safeParse({ mode: 'pinned', versionId: 'not-a-uuid' }).success).toBe(false);

    expect(FileRefSchema.safeParse(latestRef).success).toBe(true);
    expect(FileRefSchema.safeParse(pinnedRef).success).toBe(true);
    expect(PinnedFileRefSchema.safeParse(pinnedRef).success).toBe(true);
    expect(PinnedFileRefSchema.safeParse(latestRef).success).toBe(false);

    expect(
      FilesPickInputSchema.safeParse({
        purpose: 'submission',
        accept: ['.pdf', 'application/pdf'],
        multiple: true,
        projectId: 'proj-001',
      }).success
    ).toBe(true);
    expect(FilesPickResultSchema.safeParse({ status: 'cancelled' }).success).toBe(true);
    expect(FilesPickResultSchema.safeParse({ status: 'selected', refs: [latestRef] }).success).toBe(true);
    expect(FilesPickResultSchema.safeParse({ status: 'selected', refs: [] }).success).toBe(false);
    expect(
      FilesPickResultSchema.safeParse({
        status: 'selected',
        refs: Array.from({ length: 21 }, () => latestRef),
      }).success
    ).toBe(false);

    expect(
      FilesPickSubmissionResultSchema.safeParse({ status: 'selected', refs: [pinnedRef] }).success
    ).toBe(true);
    expect(
      FilesPickSubmissionResultSchema.safeParse({ status: 'selected', refs: [latestRef] }).success
    ).toBe(false);

    expect(FilesOpenPayloadSchema.safeParse({ ref: latestRef }).success).toBe(true);
    expect(FilesPreviewPayloadSchema.safeParse({ ref: pinnedRef }).success).toBe(true);
    expect(FilesRevealPayloadSchema.safeParse({ ref: latestRef }).success).toBe(true);
    expect(
      FilesIntentResolvePayloadSchema.safeParse({ intentSessionId: 'intent-1', refs: [pinnedRef] }).success
    ).toBe(true);
    expect(
      FilesIntentCancelPayloadSchema.safeParse({ intentSessionId: 'intent-1', reason: 'user_cancelled' }).success
    ).toBe(true);

    // ApiErrorEnvelope backward compatible without retryable and supports retryable boolean
    expect(
      ApiErrorEnvelopeSchema.safeParse({
        error: { code: 'NOT_FOUND', message: 'missing', requestId: 'req-1' },
      }).success
    ).toBe(true);
    expect(
      ApiErrorEnvelopeSchema.safeParse({
        error: { code: 'UNAVAILABLE', message: 'busy', requestId: 'req-2', retryable: true },
      }).success
    ).toBe(true);
  });

  it('validates Widget V2 3-size geometry, defaultSize inclusion, 2D position compatibility, and config parsing', () => {
    expect(WIDGET_GRID_CELL_SIZE).toBe(164);
    expect(WIDGET_GRID_GAP).toBe(16);
    expect(getWidgetPixelSize('sm')).toEqual({ columns: 1, rows: 1, width: 164, height: 164 });
    expect(getWidgetPixelSize('md')).toEqual({ columns: 2, rows: 1, width: 344, height: 164 });
    expect(getWidgetPixelSize('lg')).toEqual({ columns: 2, rows: 2, width: 344, height: 344 });

    // Rejects manifest widget whose defaultSize is not in allowedSizes
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        widgets: [
          {
            id: `${validManifest.id}.bad-size`,
            title: 'Bad Size',
            rendererKind: 'progress',
            allowedSizes: ['sm', 'md'],
            defaultSize: 'lg',
            dataProviderKey: 'proj-progress',
          },
        ],
      }).success
    ).toBe(false);

    // Accepts both legacy order-only and new 2D position items
    const parsedPrefs = UserPreferencesSchema.parse({
      widgets: {
        items: [
          { instanceId: 'w-legacy', widgetId: 'system.clock', size: 'sm', order: 0 },
          {
            instanceId: 'w-v2',
            widgetId: 'system.calendar',
            size: 'lg',
            order: 1,
            position: { x: 2, y: 0 },
            config: { projectId: 'proj-1' },
          },
        ],
      },
    });
    expect(parsedPrefs.widgets.items[0]?.position).toBeUndefined();
    expect(parsedPrefs.widgets.items[1]?.position).toEqual({ x: 2, y: 0 });
    expect(parseWidgetConfigParam('{"projectId":"proj-1"}')).toEqual({
      ok: true,
      config: { projectId: 'proj-1' },
    });

    // Legacy preferences without `windows` default cleanly; restore entries accept optional snapZone
    expect(parsedPrefs.windows).toEqual({ edgeSnap: true, tileGap: true });
    expect(
      UserPreferencesSchema.safeParse({
        windowRestore: [
          {
            appId: 'files.workspace',
            route: '/',
            bounds: { x: 8, y: 36, width: 671, height: 634 },
            mode: 'normal',
            snapZone: 'left',
            restoreBounds: { x: 180, y: 90, width: 960, height: 600 },
          },
        ],
      }).success
    ).toBe(true);
    expect(
      UserPreferencesSchema.safeParse({
        windowRestore: [
          {
            appId: 'files.workspace',
            route: '/',
            bounds: { x: 8, y: 36, width: 671, height: 634 },
            mode: 'normal',
            snapZone: 'invalid-zone',
          },
        ],
      }).success
    ).toBe(false);
  });
});
