import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FILES_PICK_MAX_ITEMS,
  FILES_PICK_TIMEOUT_MS,
  type FileRef,
  type GrantedApp,
  type PinnedFileRef,
} from '@swhi/system-contracts';
import { createSystem } from '@swhi/system-core';
import {
  FILES_WORKSPACE_APP_ID,
  FilesIntentError,
  FilesIntentRouter,
  buildFilesActionRoute,
  buildFilesIntentCancelRoute,
  buildFilesPickerRoute,
  type FilesIntentHostAdapter,
} from './files-intent-router';

const FILE_UUID_1 = '11111111-1111-4111-8111-111111111111';
const FILE_UUID_2 = '22222222-2222-4222-8222-222222222222';
const VER_UUID_1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const VER_UUID_2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function makePinnedRef(resourceId = FILE_UUID_1, versionId = VER_UUID_1): PinnedFileRef {
  return {
    v: 1,
    resourceId,
    revision: { mode: 'pinned', versionId },
  };
}

function makeLatestRef(resourceId = FILE_UUID_1): FileRef {
  return {
    v: 1,
    resourceId,
    revision: { mode: 'latest' },
  };
}

function makeHostAdapter(overrides: Partial<FilesIntentHostAdapter> = {}) {
  const launchedRoutes: string[] = [];
  const cancelRoutes: string[] = [];
  const adapter: FilesIntentHostAdapter = {
    isFilesWorkspaceEnabled: vi.fn(() => true),
    launchFilesWorkspace: vi.fn((route: string) => {
      launchedRoutes.push(route);
      return { ok: true };
    }),
    notifyFilesWorkspaceIfOpen: vi.fn((route: string) => {
      cancelRoutes.push(route);
    }),
    ...overrides,
  };
  return { adapter, launchedRoutes, cancelRoutes };
}

function makeGrantedApp(id: string, enabled = true): GrantedApp {
  return {
    manifest: {
      schemaVersion: 1,
      id,
      version: '1.0.0',
      name: id,
      description: id,
      aliases: [],
      icon: 'icon:folder',
      category: 'productivity',
      trustMode: 'trusted_internal',
      entry: `https://${id}.example.internal/`,
      allowedOrigins: [`https://${id}.example.internal`],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 960,
        defaultHeight: 640,
        minWidth: 680,
        minHeight: 480,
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
      capabilities: ['files:pick', 'files:open', 'files:preview', 'files:reveal'],
      sdkVersion: { min: 1, max: 1 },
    },
    grantedCapabilities: ['files:pick', 'files:open', 'files:preview', 'files:reveal'],
    enabled,
    revision: 1,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('FilesIntentRouter', () => {
  it('routes exclusively to files.workspace and rejects when files.workspace is disabled', async () => {
    const { adapter } = makeHostAdapter({
      isFilesWorkspaceEnabled: () => false,
    });
    const router = new FilesIntentRouter({ host: adapter });

    await expect(
      router.startPick(
        { callerAppId: 'production.management', callerInstanceId: 'inst-pm-1' },
        { purpose: 'reference' }
      )
    ).rejects.toMatchObject({
      name: 'FilesIntentError',
      code: 'NOT_SUPPORTED',
    });

    expect(() => router.openReference('preview', makeLatestRef())).toThrowError(FilesIntentError);
    expect(router.getActiveSessionCount()).toBe(0);
  });

  it('builds safe relative routes for picker, cancel, and reference actions without leaking paths or credentials', () => {
    const pickerRoute = buildFilesPickerRoute({
      intentSessionId: 'sess-001',
      purpose: 'submission',
      multiple: true,
      accept: ['.pdf', 'dwg'],
      projectId: 'proj-42',
    });
    expect(pickerRoute).toBe(
      '/?mode=picker&intentSessionId=sess-001&purpose=submission&multiple=1&accept=.pdf%2Cdwg&projectId=proj-42'
    );

    const openPinnedRoute = buildFilesActionRoute('preview', makePinnedRef());
    expect(openPinnedRoute).toBe(
      `/?mode=preview&resourceId=${FILE_UUID_1}&revisionMode=pinned&versionId=${VER_UUID_1}`
    );

    const openLatestRoute = buildFilesActionRoute('reveal', makeLatestRef());
    expect(openLatestRoute).toBe(
      `/?mode=reveal&resourceId=${FILE_UUID_1}&revisionMode=latest`
    );

    const cancelRoute = buildFilesIntentCancelRoute('sess-001', 'timeout');
    expect(cancelRoute).toBe('/?mode=picker-cancel&intentSessionId=sess-001&reason=timeout');

    // Over-length accept list exceeds SafeRelativeRouteSchema max (512 chars) -> INVALID_ARGUMENT
    expect(() =>
      buildFilesPickerRoute({
        intentSessionId: 'sess-001',
        purpose: 'reference',
        multiple: false,
        accept: Array.from({ length: 20 }, (_, i) => `very-long-extension-${i}-${'x'.repeat(30)}`),
      })
    ).toThrowError(FilesIntentError);
  });

  it('isolates multiple concurrent pick sessions without cross-talk', async () => {
    const { adapter, launchedRoutes } = makeHostAdapter();
    let seq = 0;
    const router = new FilesIntentRouter({
      host: adapter,
      createSessionId: () => `intent-session-${++seq}`,
    });

    const pickA = router.startPick(
      { callerAppId: 'app.alpha', callerInstanceId: 'inst-alpha' },
      { purpose: 'reference', multiple: false }
    );
    const pickB = router.startPick(
      { callerAppId: 'app.beta', callerInstanceId: 'inst-beta' },
      { purpose: 'submission', multiple: true }
    );

    expect(router.getActiveSessionCount()).toBe(2);
    expect(launchedRoutes).toHaveLength(2);
    expect(launchedRoutes[0]).toContain('intentSessionId=intent-session-1');
    expect(launchedRoutes[1]).toContain('intentSessionId=intent-session-2');

    // Resolve session B first; session A must stay pending and untouched
    router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
      intentSessionId: 'intent-session-2',
      refs: [makePinnedRef(FILE_UUID_2, VER_UUID_2)],
    });
    expect(await pickB).toEqual({
      status: 'selected',
      refs: [makePinnedRef(FILE_UUID_2, VER_UUID_2)],
    });
    expect(router.hasSession('intent-session-2')).toBe(false);
    expect(router.hasSession('intent-session-1')).toBe(true);

    // Resolve session A independently
    router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
      intentSessionId: 'intent-session-1',
      refs: [makeLatestRef(FILE_UUID_1)],
    });
    expect(await pickA).toEqual({
      status: 'selected',
      refs: [makeLatestRef(FILE_UUID_1)],
    });
    expect(router.getActiveSessionCount()).toBe(0);
  });

  it('enforces single-selection, max 20 items cap, and submission pinned-ref requirement', async () => {
    const { adapter } = makeHostAdapter();
    let seq = 0;
    const router = new FilesIntentRouter({
      host: adapter,
      createSessionId: () => `sess-${++seq}`,
    });

    // 1. Single-selection rejects > 1 item
    const singlePick = router.startPick(
      { callerAppId: 'app.alpha', callerInstanceId: 'inst-1' },
      { purpose: 'reference', multiple: false }
    );
    expect(() =>
      router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
        intentSessionId: 'sess-1',
        refs: [makeLatestRef(FILE_UUID_1), makeLatestRef(FILE_UUID_2)],
      })
    ).toThrowError(FilesIntentError);
    // Session stays alive after rejected invalid resolve so user can correct or cancel
    expect(router.hasSession('sess-1')).toBe(true);
    router.cancelPickIntent(FILES_WORKSPACE_APP_ID, { intentSessionId: 'sess-1' });
    expect(await singlePick).toEqual({ status: 'cancelled' });

    // 2. Multi-selection allows exactly 20 items and rejects 21 items
    const multiPick = router.startPick(
      { callerAppId: 'app.alpha', callerInstanceId: 'inst-1' },
      { purpose: 'reference', multiple: true }
    );
    const twentyOneRefs = Array.from({ length: FILES_PICK_MAX_ITEMS + 1 }, () => makeLatestRef());
    expect(() =>
      router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
        intentSessionId: 'sess-2',
        refs: twentyOneRefs,
      })
    ).toThrowError(FilesIntentError);

    const twentyRefs = Array.from({ length: FILES_PICK_MAX_ITEMS }, () => makeLatestRef());
    router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
      intentSessionId: 'sess-2',
      refs: twentyRefs,
    });
    const multiRes = await multiPick;
    expect(multiRes.status).toBe('selected');
    if (multiRes.status === 'selected') {
      expect(multiRes.refs).toHaveLength(20);
    }

    // 3. Submission rejects latest refs and requires pinned refs with valid versionId
    const subPick = router.startPick(
      { callerAppId: 'app.alpha', callerInstanceId: 'inst-1' },
      { purpose: 'submission', multiple: true }
    );
    expect(() =>
      router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
        intentSessionId: 'sess-3',
        refs: [makeLatestRef()],
      })
    ).toThrowError(FilesIntentError);

    router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
      intentSessionId: 'sess-3',
      refs: [makePinnedRef()],
    });
    expect(await subPick).toEqual({
      status: 'selected',
      refs: [makePinnedRef()],
    });
  });

  it('rejects resolve/cancel from any app other than files.workspace', async () => {
    const { adapter } = makeHostAdapter();
    const router = new FilesIntentRouter({
      host: adapter,
      createSessionId: () => 'sess-broker-check',
    });

    const pick = router.startPick(
      { callerAppId: 'production.management', callerInstanceId: 'inst-pm' },
      { purpose: 'reference' }
    );

    expect(() =>
      router.resolvePickIntent('production.management', {
        intentSessionId: 'sess-broker-check',
        refs: [makeLatestRef()],
      })
    ).toThrowError(expect.objectContaining({ code: 'UNAUTHORIZED' }));

    expect(() =>
      router.cancelPickIntent('other.app', {
        intentSessionId: 'sess-broker-check',
      })
    ).toThrowError(expect.objectContaining({ code: 'UNAUTHORIZED' }));

    expect(router.hasSession('sess-broker-check')).toBe(true);
    router.cancelPickIntent(FILES_WORKSPACE_APP_ID, { intentSessionId: 'sess-broker-check' });
    expect(await pick).toEqual({ status: 'cancelled' });
  });

  it('cleans up pending sessions on caller disconnect/close, global lock/logout, and dedicated 10-minute timeout', async () => {
    vi.useFakeTimers();
    const { adapter, cancelRoutes } = makeHostAdapter();
    let seq = 0;
    const router = new FilesIntentRouter({
      host: adapter,
      createSessionId: () => `sess-life-${++seq}`,
    });

    const pickA = router.startPick(
      { callerAppId: 'app.alpha', callerInstanceId: 'inst-alpha' },
      { purpose: 'reference' }
    );
    const pickB = router.startPick(
      { callerAppId: 'app.beta', callerInstanceId: 'inst-beta' },
      { purpose: 'reference' }
    );

    // 1. Targeted cleanup for inst-alpha leaves inst-beta alive
    expect(router.cancelByCallerInstance('inst-alpha', 'window_closed')).toBe(1);
    expect(await pickA).toEqual({ status: 'cancelled' });
    expect(cancelRoutes).toEqual([
      '/?mode=picker-cancel&intentSessionId=sess-life-1&reason=window_closed',
    ]);
    expect(router.hasSession('sess-life-2')).toBe(true);

    // 2. Does NOT time out after normal 10s RPC timeout (stays alive at 15s and 599s)
    vi.advanceTimersByTime(15_000);
    expect(router.hasSession('sess-life-2')).toBe(true);
    vi.advanceTimersByTime(FILES_PICK_TIMEOUT_MS - 16_000);
    expect(router.hasSession('sess-life-2')).toBe(true);

    // 3. Auto-cancels at dedicated 10-minute (600_000ms) mark and notifies files.workspace
    vi.advanceTimersByTime(1_000);
    expect(await pickB).toEqual({ status: 'cancelled' });
    expect(router.getActiveSessionCount()).toBe(0);
    expect(cancelRoutes).toContain(
      '/?mode=picker-cancel&intentSessionId=sess-life-2&reason=timeout'
    );

    // 4. Global lock/logout cancels every remaining session
    const pickC = router.startPick(
      { callerAppId: 'app.gamma', callerInstanceId: 'inst-gamma' },
      { purpose: 'submission' }
    );
    expect(router.cancelAll('session_locked')).toBe(1);
    expect(await pickC).toEqual({ status: 'cancelled' });
    expect(router.getActiveSessionCount()).toBe(0);
  });

  it('integrates with SystemCore launchApp & window.closed lifecycle cleanup', async () => {
    const core = createSystem({
      initialWorkArea: { x: 0, y: 28, width: 1280, height: 800 },
    });
    core.registerCatalog([
      makeGrantedApp('production.management', true),
      makeGrantedApp(FILES_WORKSPACE_APP_ID, true),
    ]);

    const pmLaunch = core.launchApp('production.management');
    expect(pmLaunch.ok).toBe(true);
    if (!pmLaunch.ok) return;

    const routedEvents: string[] = [];
    core.events.on('window.routeChanged', (evt) => {
      if (evt.appId === FILES_WORKSPACE_APP_ID) routedEvents.push(evt.route);
    });

    const router = new FilesIntentRouter({
      host: {
        isFilesWorkspaceEnabled: () => Boolean(core.getState().catalog[FILES_WORKSPACE_APP_ID]?.enabled),
        launchFilesWorkspace: (route) => {
          const res = core.launchApp(FILES_WORKSPACE_APP_ID, { route });
          return res.ok ? { ok: true } : { ok: false, code: res.code, message: res.message };
        },
        notifyFilesWorkspaceIfOpen: (route) => {
          const filesWin = Object.values(core.getState().windows).find(
            (w) => w.appId === FILES_WORKSPACE_APP_ID && w.runtimeState !== 'unloaded'
          );
          if (filesWin) core.setWindowRoute(filesWin.id, route);
        },
      },
      createSessionId: () => 'core-sess-1',
    });

    core.events.on('window.closed', ({ instanceId }) => {
      router.cancelByCallerInstance(instanceId, 'window_closed');
    });

    const pickPromise = router.startPick(
      { callerAppId: 'production.management', callerInstanceId: pmLaunch.value.instance.id },
      { purpose: 'submission', accept: ['.pdf'] }
    );

    const filesWin = Object.values(core.getState().windows).find(
      (w) => w.appId === FILES_WORKSPACE_APP_ID
    );
    expect(filesWin).toBeDefined();
    expect(filesWin?.route).toContain('mode=picker');
    expect(filesWin?.route).toContain('intentSessionId=core-sess-1');

    // Closing the caller window cancels its pick and notifies files.workspace via setWindowRoute
    core.closeWindow(pmLaunch.value.window.id, { force: true });
    expect(await pickPromise).toEqual({ status: 'cancelled' });
    expect(routedEvents).toContain(
      '/?mode=picker-cancel&intentSessionId=core-sess-1&reason=window_closed'
    );
  });

  it('serializes project category and forwards exact submission holds while rejecting mismatched hold credentials', async () => {
    const launchedRoutes: string[] = [];
    const router = new FilesIntentRouter({
      host: {
        isFilesWorkspaceEnabled: () => true,
        launchFilesWorkspace: (route) => {
          launchedRoutes.push(route);
          return { ok: true };
        },
        notifyFilesWorkspaceIfOpen: () => {},
      },
      createSessionId: () => 'sess-hold-1',
    });

    const pickPromise = router.startPick(
      { callerAppId: 'production.management', callerInstanceId: 'inst-pm-hold' },
      { purpose: 'submission', projectId: 'proj-ydjm', category: 'approval', multiple: false }
    );
    expect(launchedRoutes[0]).toContain('projectId=proj-ydjm');
    expect(launchedRoutes[0]).toContain('category=approval');

    const selectedRef = {
      v: 1 as const,
      resourceId: '11111111-1111-4111-8111-111111111111',
      revision: {
        mode: 'pinned' as const,
        versionId: '22222222-2222-4222-8222-222222222222',
      },
    };
    const wrongRef = {
      v: 1 as const,
      resourceId: '99999999-9999-4999-8999-999999999999',
      revision: {
        mode: 'pinned' as const,
        versionId: '22222222-2222-4222-8222-222222222222',
      },
    };

    expect(() =>
      router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
        intentSessionId: 'sess-hold-1',
        refs: [selectedRef],
        holds: [{ ref: wrongRef, holdId: '33333333-3333-4333-8333-333333333333' }],
      })
    ).toThrow(/correspond to a selected pinned file reference/);

    router.resolvePickIntent(FILES_WORKSPACE_APP_ID, {
      intentSessionId: 'sess-hold-1',
      refs: [selectedRef],
      holds: [
        {
          ref: selectedRef,
          holdId: '33333333-3333-4333-8333-333333333333',
          holdExpiresAt: '2026-12-18T10:00:00.000Z',
        },
      ],
    });

    const settled = await pickPromise;
    expect(settled).toEqual({
      status: 'selected',
      refs: [selectedRef],
      holds: [
        {
          ref: selectedRef,
          holdId: '33333333-3333-4333-8333-333333333333',
          holdExpiresAt: '2026-12-18T10:00:00.000Z',
        },
      ],
    });
  });

  it('uses host-native quick preview and quick picker without launching files.workspace, and supports escalation', async () => {
    const quickPreviewed: FileRef[] = [];
    const quickPickOpened: string[] = [];
    const quickPickCancelled: string[] = [];
    const { adapter, launchedRoutes } = makeHostAdapter({
      openQuickPreview: (ref) => quickPreviewed.push(ref),
      openQuickPicker: (req) => quickPickOpened.push(req.intentSessionId),
      cancelQuickPicker: (id) => quickPickCancelled.push(id),
    });

    let seq = 0;
    const router = new FilesIntentRouter({
      host: adapter,
      createSessionId: () => `host-sess-${++seq}`,
    });

    // 1. Direct preview routes to host quick preview overlay, never launching files.workspace
    const ref = makePinnedRef();
    router.openReference('preview', ref);
    expect(quickPreviewed).toEqual([ref]);
    expect(launchedRoutes).toEqual([]);

    // 2. Reference pick routes to host quick picker and settles via resolveHostPick
    const pickA = router.startPick(
      { callerAppId: 'system.message', callerInstanceId: 'inst-msg-1' },
      { purpose: 'reference', multiple: true }
    );
    expect(quickPickOpened).toEqual(['host-sess-1']);
    expect(launchedRoutes).toEqual([]);
    router.resolveHostPick('host-sess-1', [ref]);
    await expect(pickA).resolves.toEqual({ status: 'selected', refs: [ref] });

    // 3. Reference pick can escalate to files.workspace on user request
    const pickB = router.startPick(
      { callerAppId: 'system.message', callerInstanceId: 'inst-msg-1' },
      { purpose: 'reference', multiple: false }
    );
    expect(quickPickOpened).toEqual(['host-sess-1', 'host-sess-2']);
    router.escalatePickToFilesWorkspace('host-sess-2');
    expect(quickPickCancelled).toEqual(['host-sess-2']);
    expect(launchedRoutes).toHaveLength(1);
    router.cancelPickIntent(FILES_WORKSPACE_APP_ID, { intentSessionId: 'host-sess-2' });
    await expect(pickB).resolves.toEqual({ status: 'cancelled' });

    // 4. Submission pick still launches files.workspace directly
    const pickSub = router.startPick(
      { callerAppId: 'production.management', callerInstanceId: 'inst-pm-1' },
      { purpose: 'submission', multiple: true }
    );
    expect(launchedRoutes).toHaveLength(2);
    router.cancelAll('cleanup');
    await expect(pickSub).resolves.toEqual({ status: 'cancelled' });
  });
});
