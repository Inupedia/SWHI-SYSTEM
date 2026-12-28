import { describe, expect, it, vi } from 'vitest';
import type { GrantedApp } from '@swhi/system-contracts';
import {
  clampWindowBounds,
  computeWorkArea,
  createSystem,
  selectActiveAppSpotlightCommands,
  selectDockEntries,
  selectFocusedWindow,
  selectGrantedApps,
  selectIsSettingsFrontmost,
  selectManifestSpotlightCommands,
  selectMinimizedAppIds,
  selectRunningAppIds,
  selectSerializableRestoreEntries,
  selectVisibleWindows,
  ServiceContainer,
  ServiceGraphError,
  SystemEventBus,
  validateSpotlightCommandExecution,
} from './index.js';

function makeApp(id: string, overrides: Partial<GrantedApp['manifest']> = {}, enabled = true): GrantedApp {
  return {
    manifest: {
      schemaVersion: 1,
      id,
      version: '1.0.0',
      name: `App ${id}`,
      description: 'Test app',
      aliases: [],
      icon: 'icon:projects',
      category: 'productivity',
      entry: `https://${id}.apps.example.internal/`,
      allowedOrigins: [`https://${id}.apps.example.internal`],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 800,
        defaultHeight: 520,
        minWidth: 480,
        minHeight: 320,
        singleton: true,
        resizable: true,
        maximizable: true,
      },
      sandbox: { allowSameOrigin: false, allowForms: true },
      capabilities: ['window:title', 'theme:read'],
      sdkVersion: { min: 1, max: 1 },
      ...overrides,
    },
    grantedCapabilities: ['window:title', 'theme:read'],
    enabled,
    revision: 1,
  };
}

describe('@swhi/system-core — Window & App State Machine (T09, T10, T11, T15)', () => {
  it('blocks launching unauthorized or disabled apps and deduplicates singleton launches (T08, T09)', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('alpha'), makeApp('disabled-app', {}, false)]);

    expect(sys.launchApp('unknown').ok).toBe(false);
    const disabledRes = sys.launchApp('disabled-app');
    expect(disabledRes.ok).toBe(false);
    if (!disabledRes.ok) expect(disabledRes.code).toBe('APP_DISABLED');

    const first = sys.launchApp('alpha');
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    expect(first.value.reused).toBe(false);

    // Launch again with a deep-link route: must reuse primary window, not create second
    const second = sys.launchApp('alpha', { route: '/items/42' });
    expect(second.ok).toBe(true);
    if (!second.ok) return;
    expect(second.value.reused).toBe(true);
    expect(second.value.window.id).toBe(first.value.window.id);
    expect(second.value.window.route).toBe('/items/42');
    expect(Object.keys(sys.getState().windows)).toHaveLength(1);

    // Invalid route must be rejected
    const badRoute = sys.launchApp('alpha', { route: 'javascript:alert(1)' });
    expect(badRoute.ok).toBe(false);
    if (!badRoute.ok) expect(badRoute.code).toBe('INVALID_ROUTE');
  });

  it('maintains z-order, focus handoff, maximize/restore, and minimize/restore invariants (T10)', () => {
    const sys = createSystem({
      initialWorkArea: { x: 0, y: 28, width: 1366, height: 650 },
    });
    sys.registerCatalog([makeApp('a'), makeApp('b')]);

    const aRes = sys.launchApp('a');
    const bRes = sys.launchApp('b');
    if (!aRes.ok || !bRes.ok) throw new Error('launch failed');
    const winA = aRes.value.window.id;
    const winB = bRes.value.window.id;

    expect(selectFocusedWindow(sys.getState())?.id).toBe(winB);
    expect(sys.getState().windows[winB]!.zIndex).toBeGreaterThan(sys.getState().windows[winA]!.zIndex);

    // Focus A -> A rises above B
    sys.focusWindow(winA);
    expect(selectFocusedWindow(sys.getState())?.id).toBe(winA);
    expect(sys.getState().windows[winA]!.zIndex).toBeGreaterThan(sys.getState().windows[winB]!.zIndex);

    // Maximize A -> remembers restoreBounds, then minimize A -> focus falls back to B
    const beforeMax = { ...sys.getState().windows[winA]!.bounds };
    sys.maximizeWindow(winA);
    expect(sys.getState().windows[winA]!.mode).toBe('maximized');
    expect(sys.getState().windows[winA]!.bounds).toEqual({ x: 0, y: 28, width: 1366, height: 650 });

    sys.minimizeWindow(winA);
    expect(sys.getState().windows[winA]!.mode).toBe('minimized');
    expect(sys.getState().windows[winA]!.restoreMode).toBe('maximized');
    expect(selectFocusedWindow(sys.getState())?.id).toBe(winB);
    expect(selectVisibleWindows(sys.getState()).map((w) => w.id)).toEqual([winB]);

    // Restore A -> returns to maximized (previous mode before minimize!)
    sys.restoreWindow(winA);
    expect(sys.getState().windows[winA]!.mode).toBe('maximized');
    expect(selectFocusedWindow(sys.getState())?.id).toBe(winA);

    // Toggle maximize off -> returns to original normal bounds
    sys.maximizeWindow(winA);
    expect(sys.getState().windows[winA]!.mode).toBe('normal');
    expect(sys.getState().windows[winA]!.bounds).toEqual(beforeMax);

    // Dirty close guard & forced close
    sys.setWindowDirty(winA, true);
    const blocked = sys.closeWindow(winA);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('WINDOW_DIRTY');

    expect(sys.closeWindow(winA, { force: true }).ok).toBe(true);
    expect(selectFocusedWindow(sys.getState())?.id).toBe(winB);

    // Closing last window returns focus to desktop (null)
    sys.closeWindow(winB);
    expect(selectFocusedWindow(sys.getState())).toBeNull();
    expect(Object.keys(sys.getState().instances)).toHaveLength(0);
  });

  it('re-clamps normal & maximized windows on viewport shrink and dock changes (T11)', () => {
    const workArea1920 = computeWorkArea({ width: 1920, height: 1080 }, { position: 'bottom', iconSize: 56, autoHide: false });
    const sys = createSystem({ initialWorkArea: workArea1920 });
    sys.registerCatalog([makeApp('editor')]);

    const res = sys.launchApp('editor', {
      bounds: { x: 1400, y: 700, width: 800, height: 600 },
    });
    if (!res.ok) throw new Error('launch failed');
    const winId = res.value.window.id;

    // Shrink viewport to narrow 640x420 & dock on left
    const smallArea = computeWorkArea({ width: 640, height: 420 }, { position: 'left', iconSize: 52, autoHide: false });
    sys.updateViewport(smallArea);

    const w = sys.getState().windows[winId]!;
    expect(w.bounds.width).toBeLessThanOrEqual(smallArea.width);
    expect(w.bounds.height).toBeLessThanOrEqual(smallArea.height);
    expect(w.bounds.y).toBeGreaterThanOrEqual(smallArea.y);
    expect(w.bounds.x + w.bounds.width).toBeGreaterThanOrEqual(smallArea.x + 120);

    // Explicit clamp degradation when minWidth exceeds tiny workArea
    const tiny = clampWindowBounds(
      { x: 500, y: 500, width: 800, height: 600 },
      { x: 0, y: 28, width: 320, height: 220 },
      { minWidth: 640, minHeight: 420 }
    );
    expect(tiny.width).toBe(320);
    expect(tiny.height).toBe(220);
    expect(tiny.y).toBe(28);

    // When Dock autoHide is enabled, workArea reclaims 100% of remaining viewport height (zero leftover gap)
    sys.maximizeWindow(winId);
    const autoHideArea = computeWorkArea(
      { width: 1512, height: 920 },
      { position: 'bottom', iconSize: 56, autoHide: true }
    );
    expect(autoHideArea).toEqual({ x: 0, y: 28, width: 1512, height: 892 });
    sys.updateViewport(autoHideArea);
    const maxWin = sys.getState().windows[winId]!;
    expect(maxWin.mode).toBe('maximized');
    expect(maxWin.bounds).toEqual({ x: 0, y: 28, width: 1512, height: 892 });
  });

  it('immediately closes running windows when an app grant is revoked and cleans up on session reset (T08, T15)', () => {
    const sys = createSystem();
    const closedEvents: string[] = [];
    sys.events.on('window.closed', (e) => closedEvents.push(e.windowId));

    sys.registerCatalog([makeApp('a'), makeApp('b')]);
    const aRes = sys.launchApp('a');
    const bRes = sys.launchApp('b');
    if (!aRes.ok || !bRes.ok) throw new Error('launch failed');

    sys.focusWindow(aRes.value.window.id);
    sys.publishContext(aRes.value.window.id, { type: 'example.record', id: 'rec-1' });
    expect(sys.getState().activeContext?.windowId).toBe(aRes.value.window.id);
    expect(sys.getState().lastBusinessContext?.windowId).toBe(aRes.value.window.id);

    // Focusing window 'b' (which has not published context) switches activeContext to null while preserving 'a' in lastBusinessContext
    sys.focusWindow(bRes.value.window.id);
    expect(sys.getState().activeContext).toBeNull();
    expect(sys.getState().lastBusinessContext?.windowId).toBe(aRes.value.window.id);

    // Re-focusing window 'a' immediately restores its activeContext without re-publishing
    sys.focusWindow(aRes.value.window.id);
    expect(sys.getState().activeContext?.windowId).toBe(aRes.value.window.id);

    // Revoke app 'a' from catalog
    const reg = sys.registerCatalog([makeApp('b')]);
    expect(reg.ok && reg.value.revokedAppIds).toEqual(['a']);
    expect(closedEvents).toContain(aRes.value.window.id);
    expect(sys.getState().activeContext).toBeNull();
    expect(sys.getState().lastBusinessContext).toBeNull();
    expect(Object.keys(sys.getState().windows)).toEqual([bRes.value.window.id]);

    // Dock entries deduplicate pinned + running and exclude revoked
    const dock = selectDockEntries(sys.getState(), ['a', 'b']);
    expect(dock).toHaveLength(1);
    expect(dock[0]!.app.manifest.id).toBe('b');
    expect(dock[0]!.running).toBe(true);

    // Serializable restore entries only include enabled apps
    const restore = selectSerializableRestoreEntries(sys.getState());
    expect(restore).toHaveLength(1);
    expect(restore[0]!.appId).toBe('b');

    // Session reset clears everything
    sys.resetSession('logout');
    expect(Object.keys(sys.getState().catalog)).toHaveLength(0);
    expect(Object.keys(sys.getState().windows)).toHaveLength(0);
    expect(sys.getState().focusedWindowId).toBeNull();
  });

  it('handles app lifecycle ready -> failed -> retry and 50 open/close cycles without leaks (T25)', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('probe')]);

    for (let i = 0; i < 50; i++) {
      const launched = sys.launchApp('probe');
      expect(launched.ok).toBe(true);
      if (!launched.ok) return;
      sys.markAppFailed(launched.value.instance.id, 'TIMEOUT', 'handshake timed out');
      expect(sys.getState().windows[launched.value.window.id]!.status).toBe('failed');
      sys.retryApp(launched.value.instance.id);
      expect(sys.getState().windows[launched.value.window.id]!.status).toBe('loading');
      sys.markAppReady(launched.value.instance.id);
      expect(sys.getState().windows[launched.value.window.id]!.status).toBe('ready');
      sys.closeWindow(launched.value.window.id);
    }

    expect(Object.keys(sys.getState().windows)).toHaveLength(0);
    expect(Object.keys(sys.getState().instances)).toHaveLength(0);
    expect(sys.events.listenerCount()).toBe(0);
  });

  it('covers move, resize, title, route, overlays, settings, restoreWindows, and negative paths', () => {
    const rightArea = computeWorkArea(
      { width: 1440, height: 900 },
      { position: 'right', iconSize: 56, autoHide: false }
    );
    expect(rightArea.x).toBe(0);
    expect(rightArea.width).toBeLessThan(1440);

    const sys = createSystem({ initialWorkArea: rightArea });
    const fixedApp = makeApp('fixed', {
      window: {
        defaultMode: 'normal',
        defaultWidth: 500,
        defaultHeight: 400,
        minWidth: 400,
        minHeight: 300,
        singleton: true,
        resizable: false,
        maximizable: false,
      },
    });
    const normalApp = makeApp('norm');
    sys.registerCatalog([fixedApp, normalApp]);

    expect(selectGrantedApps(sys.getState())).toHaveLength(2);

    // Non-existent window/instance error paths
    expect(sys.focusWindow('missing').ok).toBe(false);
    expect(sys.moveWindow('missing', { x: 0, y: 0 }).ok).toBe(false);
    expect(sys.resizeWindow('missing', { x: 0, y: 0, width: 400, height: 300 }).ok).toBe(false);
    expect(sys.minimizeWindow('missing').ok).toBe(false);
    expect(sys.maximizeWindow('missing').ok).toBe(false);
    expect(sys.restoreWindow('missing').ok).toBe(false);
    expect(sys.closeWindow('missing').ok).toBe(false);
    expect(sys.setWindowTitle('missing', 'x').ok).toBe(false);
    expect(sys.setWindowRoute('missing', '/a').ok).toBe(false);
    expect(sys.setWindowDirty('missing', true).ok).toBe(false);
    expect(sys.publishContext('missing', { type: 'a.b', id: '1' }).ok).toBe(false);
    expect(sys.markAppReady('missing').ok).toBe(false);
    expect(sys.markAppFailed('missing', 'E', 'err').ok).toBe(false);
    expect(sys.retryApp('missing').ok).toBe(false);
    expect(sys.terminateApp('missing').ok).toBe(false);

    // Non-resizable & non-maximizable guards
    const fixedLaunch = sys.launchApp('fixed');
    if (!fixedLaunch.ok) throw new Error('launch failed');
    const fixedWinId = fixedLaunch.value.window.id;
    expect(sys.maximizeWindow(fixedWinId).ok).toBe(false);
    expect(sys.resizeWindow(fixedWinId, { x: 50, y: 50, width: 600, height: 500 }).ok).toBe(false);

    // Normal window move, resize, title, route, overlay, settings
    const normLaunch = sys.launchApp('norm');
    if (!normLaunch.ok) throw new Error('launch failed');
    const normWinId = normLaunch.value.window.id;
    const normInstId = normLaunch.value.instance.id;

    const moved = sys.moveWindow(normWinId, { x: 100, y: 80 });
    expect(moved.ok).toBe(true);
    const resized = sys.resizeWindow(normWinId, { x: 100, y: 80, width: 700, height: 480 });
    expect(resized.ok && resized.value.width).toBe(700);

    sys.setWindowTitle(normWinId, '  自定义标题  ');
    expect(sys.getState().windows[normWinId]!.title).toBe('自定义标题');
    expect(sys.setWindowRoute(normWinId, '/detail/1').ok).toBe(true);
    expect(sys.setWindowRoute(normWinId, '//evil.com').ok).toBe(false);
    expect(sys.publishContext(normWinId, { type: 'INVALID', id: '1' }).ok).toBe(false);

    // Overlays & settings (including Mission Control)
    sys.toggleOverlay('spotlight');
    expect(sys.getState().activeOverlay).toBe('spotlight');
    sys.toggleOverlay('mission-control');
    expect(sys.getState().activeOverlay).toBe('mission-control');
    sys.toggleOverlay('mission-control');
    expect(sys.getState().activeOverlay).toBe('none');
    sys.setSettingsOpen(true);
    expect(sys.getState().settingsOpen).toBe(true);

    // Running & minimized selectors + minimizeAllWindows + focus minimized restores
    expect(selectRunningAppIds(sys.getState()).has('norm')).toBe(true);
    sys.minimizeAllWindows();
    expect(selectMinimizedAppIds(sys.getState()).has('norm')).toBe(true);
    expect(selectFocusedWindow(sys.getState())).toBeNull();
    // Moving a minimized window is disallowed
    expect(sys.moveWindow(normWinId, { x: 20, y: 20 }).ok).toBe(false);
    // Focusing a minimized window restores it
    sys.focusWindow(normWinId);
    expect(sys.getState().windows[normWinId]!.mode).toBe('normal');

    // Terminate instance directly
    sys.terminateApp(normInstId);
    expect(sys.getState().windows[normWinId]).toBeUndefined();

    // restoreWindows ignores ungranted app and restores valid one
    const restored = sys.restoreWindows([
      { appId: 'ungranted', route: '/', bounds: { x: 10, y: 40, width: 500, height: 400 }, mode: 'normal' },
      { appId: 'norm', route: '/saved', bounds: { x: 40, y: 60, width: 620, height: 440 }, mode: 'maximized' },
    ]);
    expect(restored.ok && restored.value.restoredCount).toBe(1);
    const restoredWin = Object.values(sys.getState().windows).find((w) => w.appId === 'norm');
    expect(restoredWin?.mode).toBe('maximized');
    expect(restoredWin?.route).toBe('/saved');
  });
});

describe('SystemEventBus — Error isolation & loop prevention', () => {
  it('isolates failing listeners and guards against recursive infinite loops', () => {
    const errors: unknown[] = [];
    const bus = new SystemEventBus({
      maxEmitDepth: 3,
      onListenerError: (_evt, err) => errors.push(err),
    });

    const reached = vi.fn();
    bus.on('window.focused', () => {
      throw new Error('boom');
    });
    const unsub = bus.on('window.focused', reached);

    bus.emit('window.focused', { windowId: 'w1' });
    expect(reached).toHaveBeenCalledOnce();
    expect(errors).toHaveLength(1);

    // Self-re-emitting loop must halt at maxEmitDepth
    bus.on('overlay.changed', (p) => {
      bus.emit('overlay.changed', p);
    });
    bus.emit('overlay.changed', { overlay: 'spotlight' });
    expect(errors.length).toBeGreaterThanOrEqual(2);

    unsub();
    bus.clear();
    expect(bus.listenerCount()).toBe(0);
  });
});

describe('ServiceContainer — Topological boot, rollback, and reverse dispose', () => {
  it('boots in topological order, isolates non-critical failures, and disposes in reverse order', async () => {
    const trace: string[] = [];
    const container = new ServiceContainer();

    container
      .register({
        id: 'api',
        scope: 'process',
        initialize: async () => { trace.push('init:api'); },
        start: async () => { trace.push('start:api'); },
        dispose: async () => { trace.push('dispose:api'); },
      })
      .register({
        id: 'catalog',
        scope: 'session',
        dependencies: ['api'],
        initialize: async () => { trace.push('init:catalog'); },
        start: async () => { trace.push('start:catalog'); },
        dispose: async () => { trace.push('dispose:catalog'); },
      })
      .register({
        id: 'widgets',
        scope: 'session',
        critical: false,
        dependencies: ['catalog'],
        initialize: async () => { throw new Error('widget feed offline'); },
      });

    await container.bootScope('process');
    await container.bootScope('session');

    expect(trace).toEqual(['init:api', 'start:api', 'init:catalog', 'start:catalog']);
    const widgetStatus = container.getStatuses().find((s) => s.id === 'widgets');
    expect(widgetStatus?.state).toBe('failed');

    // Dispose session only leaves process intact; idempotent on repeat
    await container.disposeScope('session');
    await container.disposeScope('session');
    expect(trace).toEqual(['init:api', 'start:api', 'init:catalog', 'start:catalog', 'dispose:catalog']);
  });

  it('detects duplicate, missing, and cyclic dependencies and rolls back on critical failure', async () => {
    const c1 = new ServiceContainer();
    c1.register({ id: 'a' });
    expect(() => c1.register({ id: 'a' })).toThrow(ServiceGraphError);

    const c2 = new ServiceContainer();
    c2.register({ id: 'a', dependencies: ['missing'] });
    expect(() => c2.getTopologicalOrder()).toThrow(/unknown service/);

    const c3 = new ServiceContainer();
    c3.register({ id: 'a', dependencies: ['b'] });
    c3.register({ id: 'b', dependencies: ['a'] });
    expect(() => c3.getTopologicalOrder()).toThrow(/Circular/);

    const rolledBack: string[] = [];
    const c4 = new ServiceContainer();
    c4.register({
      id: 'first',
      initialize: async () => {},
      dispose: async () => { rolledBack.push('first'); },
    }).register({
      id: 'second',
      dependencies: ['first'],
      initialize: async () => { throw new Error('fatal'); },
    });

    await expect(c4.bootScope('process')).rejects.toThrow(/fatal/);
    expect(rolledBack).toEqual(['first']);

    // AbortSignal cancels boot cleanly
    const c5 = new ServiceContainer();
    c5.register({ id: 'aborted', initialize: async () => {} });
    const ac = new AbortController();
    ac.abort();
    await expect(c5.bootScope('process', ac.signal)).rejects.toThrow(/aborted/i);

    // Process cannot depend on session
    const c6 = new ServiceContainer();
    c6.register({ id: 'sess', scope: 'session' });
    c6.register({ id: 'proc', scope: 'process', dependencies: ['sess'] });
    expect(() => c6.getTopologicalOrder('process')).toThrow(/cannot depend on session/);
  });

  it('registers app-scoped Spotlight commands, prioritizes focused window, preserves on minimize, and cleans up on close/unload', () => {
    const sys = createSystem();
    const makeNavApp = (id: string): GrantedApp => ({
      ...makeApp(id, {
        trustMode: 'trusted_internal',
        sandbox: { allowSameOrigin: true, allowForms: true },
        capabilities: ['window:title', 'theme:read', 'navigation:receive'],
      }),
      grantedCapabilities: ['window:title', 'theme:read', 'navigation:receive'],
    });
    sys.registerCatalog([makeNavApp('alpha'), makeNavApp('beta')]);
    const aRes = sys.launchApp('alpha');
    const bRes = sys.launchApp('beta');
    if (!aRes.ok || !bRes.ok) throw new Error('launch failed');

    expect(
      sys.setWindowCommands(aRes.value.window.id, [
        { id: 'a-1', title: 'Alpha Board', group: 'Workspace', keywords: ['board'], route: '/board' },
      ]).ok
    ).toBe(true);
    expect(
      sys.setWindowCommands(bRes.value.window.id, [
        { id: 'b-1', title: 'Beta Gantt', group: 'Planning', keywords: ['gantt'], route: '/gantt' },
      ]).ok
    ).toBe(true);

    const bundles1 = selectActiveAppSpotlightCommands(sys.getState());
    expect(bundles1.map((b) => b.appId)).toEqual(['beta', 'alpha']);
    expect(bundles1[0]?.focused).toBe(true);

    // P1-4: single-window minimize transitions to idle without clearing registered dynamic commands
    sys.minimizeWindow(aRes.value.window.id);
    expect(sys.getState().windowCommands[aRes.value.window.id]).toHaveLength(1);
    expect(selectActiveAppSpotlightCommands(sys.getState()).map((b) => b.appId)).toEqual([
      'beta',
      'alpha',
    ]);
    sys.restoreWindow(aRes.value.window.id);
    const bundles2 = selectActiveAppSpotlightCommands(sys.getState());
    expect(bundles2.map((b) => b.appId)).toEqual(['alpha', 'beta']);

    sys.closeWindow(aRes.value.window.id, { force: true });
    const bundles3 = selectActiveAppSpotlightCommands(sys.getState());
    expect(bundles3.map((b) => b.appId)).toEqual(['beta']);
  });

  it('manages 3-state app resource lifecycle (active/idle/unloaded) and protects dirty drafts', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('production.management')]);
    const res = sys.launchApp('production.management', { route: '/projects/project-1/stages/stage-1/planning' });
    if (!res.ok) throw new Error('launch failed');
    const winId = res.value.window.id;

    expect(sys.getState().windows[winId]?.runtimeState).toBe('active');

    // Minimizing transitions active -> idle
    sys.minimizeWindow(winId);
    expect(sys.getState().windows[winId]?.runtimeState).toBe('idle');

    // Dirty window cannot be unloaded
    sys.setWindowDirty(winId, true);
    const blocked = sys.unloadWindow(winId);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('WINDOW_DIRTY');

    // Clean window unloads while preserving route & metadata
    sys.setWindowDirty(winId, false);
    expect(sys.unloadWindow(winId).ok).toBe(true);
    const unloaded = sys.getState().windows[winId]!;
    expect(unloaded.runtimeState).toBe('unloaded');
    expect(unloaded.route).toBe('/projects/project-1/stages/stage-1/planning');

    // Restoring transitions unloaded -> active and marks loading for clean iframe remount
    sys.restoreWindow(winId);
    const restored = sys.getState().windows[winId]!;
    expect(restored.runtimeState).toBe('active');
    expect(restored.status).toBe('loading');
    expect(restored.route).toBe('/projects/project-1/stages/stage-1/planning');
  });
});

describe('@swhi/system-core — Transient preview windows (AF-S4/AF-S5)', () => {
  function makePreviewApp(): GrantedApp {
    const app = makeApp('factory.preview.abc12345', {
      name: '科学计算器预览',
      category: 'utilities',
    });
    app.manifest.entry = 'https://factory-preview.example.internal/releases/pv-1/index.html';
    app.manifest.allowedOrigins = ['https://factory-preview.example.internal'];
    app.manifest.defaultRoute = '/';
    app.manifest.sandbox = { allowSameOrigin: true, allowForms: true };
    app.manifest.trustMode = 'trusted_internal';
    return app;
  }

  it('opens a transient app outside the catalog, Dock, Spotlight, and window restore', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('alpha')]);
    const preview = makePreviewApp();

    const opened = sys.openTransientApp(preview);
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;

    const state = sys.getState();
    expect(state.transientApps?.[preview.manifest.id]).toBeTruthy();
    expect(state.windows[opened.value.window.id]?.appId).toBe(preview.manifest.id);
    expect(state.focusedWindowId).toBe(opened.value.window.id);

    // Catalog/Dock/Launchpad/Spotlight/restore surfaces must not expose previews.
    expect(selectGrantedApps(state).map((app) => app.manifest.id)).toEqual(['alpha']);
    expect(selectDockEntries(state, [preview.manifest.id])).toEqual([]);
    expect(selectSerializableRestoreEntries(state)).toEqual([]);

    sys.setWindowCommands(opened.value.window.id, [
      { id: 'preview-1', title: '预览命令', route: '/preview' },
    ]);
    expect(selectActiveAppSpotlightCommands(sys.getState())).toEqual([]);

    // A singleton re-open focuses the existing preview window instead of duplicating it.
    const reopened = sys.openTransientApp(preview);
    expect(reopened.ok && reopened.value.reused).toBe(true);
    expect(Object.keys(sys.getState().windows)).toHaveLength(1);
  });

  it('survives catalog refreshes and closes cleanly without touching catalog windows', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('alpha')]);
    const alpha = sys.launchApp('alpha');
    if (!alpha.ok) throw new Error('launch failed');

    const preview = makePreviewApp();
    const opened = sys.openTransientApp(preview);
    if (!opened.ok) throw new Error('preview launch failed');

    // Catalog refresh must not revoke transient windows.
    sys.registerCatalog([makeApp('alpha'), makeApp('beta')]);
    expect(sys.getState().windows[opened.value.window.id]?.appId).toBe(preview.manifest.id);
    expect(sys.getState().transientApps?.[preview.manifest.id]).toBeTruthy();
    expect(sys.getState().catalog[preview.manifest.id]).toBeUndefined();

    // Closing the preview window does not mutate the catalog or the catalog window.
    expect(sys.closeWindow(opened.value.window.id).ok).toBe(true);
    expect(sys.getState().transientApps?.[preview.manifest.id]).toBeUndefined();
    expect(Object.keys(sys.getState().catalog)).toEqual(['alpha', 'beta']);
    expect(sys.getState().windows[alpha.value.window.id]).toBeTruthy();

    // Explicit closeTransientApp removes every preview window/instance.
    const second = sys.openTransientApp(preview);
    if (!second.ok) throw new Error('preview relaunch failed');
    const closed = sys.closeTransientApp(preview.manifest.id);
    expect(closed.ok && closed.value.closedWindows).toBe(1);
    expect(sys.getState().transientApps?.[preview.manifest.id]).toBeUndefined();
    expect(Object.keys(sys.getState().windows)).toEqual([alpha.value.window.id]);

    // Session reset clears transient apps entirely.
    const third = sys.openTransientApp(preview);
    expect(third.ok).toBe(true);
    sys.resetSession('logout');
    expect(sys.getState().transientApps).toEqual({});
    expect(Object.keys(sys.getState().windows)).toHaveLength(0);
  });

  it('rejects catalog/disabled apps as transient and requires trusted_internal', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('alpha')]);
    expect(sys.openTransientApp(makeApp('alpha')).ok).toBe(false);
    expect(sys.openTransientApp(makePreviewApp())).toBeDefined();

    const disabled = makeApp('factory.preview.disabled1');
    disabled.enabled = false;
    const disabledRes = sys.openTransientApp(disabled);
    expect(disabledRes.ok).toBe(false);
    if (!disabledRes.ok) expect(disabledRes.code).toBe('APP_DISABLED');

    const external = makeApp('factory.preview.external1', { trustMode: 'external_link' });
    external.manifest.allowedOrigins = ['https://factory-preview.example.internal'];
    const externalRes = sys.openTransientApp(external);
    expect(externalRes.ok).toBe(false);
    if (!externalRes.ok) expect(externalRes.code).toBe('ACTION_NOT_ALLOWED');
  });
});

describe('SystemCore — Desktop UX & Window Interaction Regressions', () => {
  it('cleans up windowCommands when terminateApp closes a window', () => {
    const sys = createSystem();
    const editorApp: GrantedApp = {
      ...makeApp('editor', {
        trustMode: 'trusted_internal',
        sandbox: { allowSameOrigin: true, allowForms: true },
        capabilities: ['window:title', 'navigation:receive'],
      }),
      grantedCapabilities: ['window:title', 'navigation:receive'],
    };
    sys.registerCatalog([editorApp]);
    const launched = sys.launchApp('editor');
    if (!launched.ok) throw new Error('launch failed');

    sys.setWindowCommands(launched.value.window.id, [
      { id: 'cmd-save', title: '保存文档', route: '/save' },
    ]);
    expect(sys.getState().windowCommands[launched.value.window.id]).toHaveLength(1);

    sys.terminateApp(launched.value.instance.id);
    expect(sys.getState().windowCommands[launched.value.window.id]).toBeUndefined();
  });

  it('enforces navigation:receive and trustMode for both navigate & draft dynamic commands, prunes on catalog update, and re-emits explicit singleton routes (P1-5, P2-2)', () => {
    const sys = createSystem();
    const makeNavCapApp = (caps: GrantedApp['grantedCapabilities']): GrantedApp => ({
      ...makeApp('im.captest', {
        trustMode: 'trusted_internal',
        sandbox: { allowSameOrigin: true, allowForms: true },
        capabilities: ['window:title', 'navigation:receive'],
      }),
      grantedCapabilities: caps,
    });

    sys.registerCatalog([makeNavCapApp(['window:title', 'navigation:receive'])]);
    const launched = sys.launchApp('im.captest', { route: '/unread' });
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;
    const instId = launched.value.instance.id;
    sys.markAppReady(instId);

    // P1-5: explicit singleton launchApp with SAME route still emits window.routeChanged
    const routeEvents: string[] = [];
    sys.events.on('window.routeChanged', (evt) => {
      if (evt.windowId === winId) routeEvents.push(evt.route);
    });
    const relaunched = sys.launchApp('im.captest', { route: '/unread' });
    expect(relaunched.ok && relaunched.value.reused).toBe(true);
    expect(routeEvents).toEqual(['/unread']);

    // Register both dynamic navigate and draft commands
    expect(
      sys.setWindowCommands(winId, [
        { id: 'nav-inbox', title: '收件箱', route: '/inbox' },
        { id: 'draft-note', title: '快速笔记', mode: 'draft' },
      ]).ok
    ).toBe(true);
    expect(selectActiveAppSpotlightCommands(sys.getState())[0]?.commands).toHaveLength(2);

    // P2-2: revoking `navigation:receive` prunes dynamic commands and blocks BOTH navigate and draft
    sys.registerCatalog([makeNavCapApp(['window:title'])]);
    expect(sys.getState().windowCommands[winId]).toBeUndefined();
    expect(selectActiveAppSpotlightCommands(sys.getState())).toEqual([]);

    // Even if state were checked before cleanup (e.g. stale snapshot with windowCommands intact),
    // BOTH selector and validator must reject dynamic navigate & draft with CAPABILITY_DENIED.
    const stateWithStaleCommands = {
      ...sys.getState(),
      windowCommands: {
        [winId]: [
          { id: 'nav-inbox', title: '收件箱', keywords: [], route: '/inbox' },
          { id: 'draft-note', title: '快速笔记', keywords: [], mode: 'draft' as const },
        ],
      },
    };
    expect(selectActiveAppSpotlightCommands(stateWithStaleCommands)).toEqual([]);
    const navBlocked = validateSpotlightCommandExecution(stateWithStaleCommands, {
      source: 'instance',
      appId: 'im.captest',
      instanceId: instId,
      windowId: winId,
      commandId: 'nav-inbox',
      mode: 'navigate',
      lockedRoute: '/inbox',
    });
    expect(navBlocked).toMatchObject({ ok: false, code: 'CAPABILITY_DENIED' });
    const draftBlocked = validateSpotlightCommandExecution(stateWithStaleCommands, {
      source: 'instance',
      appId: 'im.captest',
      instanceId: instId,
      windowId: winId,
      commandId: 'draft-note',
      mode: 'draft',
      inputText: 'hello',
    });
    expect(draftBlocked).toMatchObject({ ok: false, code: 'CAPABILITY_DENIED' });
  });

  it('discovers static manifest commands before launch, enforces permissions, and clears dynamic commands on unload/fail', () => {
    const sys = createSystem();
    const msgApp: GrantedApp = {
      ...makeApp('im.demo', {
        name: '演示协作应用',
        trustMode: 'trusted_internal',
        sandbox: { allowSameOrigin: true, allowForms: true },
        capabilities: ['window:title', 'navigation:receive'],
        spotlightCommands: [
          {
            id: 'view-unread',
            title: '查看未读',
            group: '快捷入口',
            keywords: ['未读'],
            route: '/unread',
            requiredPermission: 'demo:read',
          },
          {
            id: 'admin-audit',
            title: '审计日志',
            keywords: ['审计'],
            route: '/audit',
            requiredPermission: 'demo:admin',
          },
        ],
      }),
      grantedCapabilities: ['window:title', 'navigation:receive'],
      grantedPermissions: ['demo:read', 'demo:draft'],
    };
    sys.registerCatalog([msgApp]);

    // 1. Static discovery works while app is NOT running and filters by grantedPermissions
    const manifestBundles = selectManifestSpotlightCommands(sys.getState());
    expect(manifestBundles).toHaveLength(1);
    expect(manifestBundles[0]?.running).toBe(false);
    expect(manifestBundles[0]?.commands.map((c) => c.id)).toEqual(['view-unread']);

    // Execution validation succeeds for permitted static command and blocks unpermitted one
    expect(
      validateSpotlightCommandExecution(sys.getState(), {
        source: 'manifest',
        appId: 'im.demo',
        commandId: 'view-unread',
      }).ok
    ).toBe(true);
    const deniedStatic = validateSpotlightCommandExecution(sys.getState(), {
      source: 'manifest',
      appId: 'im.demo',
      commandId: 'admin-audit',
    });
    expect(deniedStatic.ok).toBe(false);
    if (!deniedStatic.ok) expect(deniedStatic.code).toBe('PERMISSION_DENIED');

    // 2. Dynamic draft command respects permissions and target-lock policy
    const launched = sys.launchApp('im.demo');
    if (!launched.ok) throw new Error('launch failed');
    sys.markAppReady(launched.value.instance.id);
    const setRes = sys.setWindowCommands(launched.value.window.id, [
      {
        id: 'compose-draft',
        title: '新建草稿',
        mode: 'draft',
        requiredPermission: 'demo:draft',
        target: { id: 'ctx-a', type: 'room', label: '上下文 A' },
        input: { placeholder: '输入内容', maxLength: 100 },
      },
      {
        id: 'forbidden-draft',
        title: '无权草稿',
        mode: 'draft',
        requiredPermission: 'demo:admin',
        target: { id: 'ctx-a', type: 'room', label: '上下文 A' },
      },
    ]);
    expect(setRes.ok).toBe(true);

    const active = selectActiveAppSpotlightCommands(sys.getState());
    expect(active[0]?.commands.map((c) => c.id)).toEqual(['compose-draft']);

    // Switching live target to ctx-b keeps lockedTarget ctx-a under lock-and-revalidate
    sys.setWindowCommands(launched.value.window.id, [
      {
        id: 'compose-draft',
        title: '新建草稿',
        mode: 'draft',
        requiredPermission: 'demo:draft',
        target: { id: 'ctx-b', type: 'room', label: '上下文 B' },
      },
    ]);
    const validated = validateSpotlightCommandExecution(sys.getState(), {
      source: 'instance',
      appId: 'im.demo',
      instanceId: launched.value.instance.id,
      windowId: launched.value.window.id,
      commandId: 'compose-draft',
      mode: 'draft',
      lockedTarget: { id: 'ctx-a', type: 'room', label: '上下文 A' },
      inputText: '草稿正文',
    });
    expect(validated.ok).toBe(true);
    if (validated.ok) {
      expect(validated.target?.id).toBe('ctx-a');
    }

    // 3. Unloading window clears dynamic commands immediately while preserving static manifest commands
    expect(sys.unloadWindow(launched.value.window.id).ok).toBe(true);
    expect(sys.getState().windowCommands[launched.value.window.id]).toBeUndefined();
    expect(selectActiveAppSpotlightCommands(sys.getState())).toEqual([]);
    expect(selectManifestSpotlightCommands(sys.getState())[0]?.commands.map((c) => c.id)).toEqual([
      'view-unread',
    ]);
  });

  it('tracks Settings z-order relative to app windows and minimizes Settings on minimizeAllWindows', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('notes')]);
    const launched = sys.launchApp('notes');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;

    sys.setSettingsOpen(true);
    expect(selectIsSettingsFrontmost(sys.getState())).toBe(true);

    sys.focusWindow(winId);
    expect(selectIsSettingsFrontmost(sys.getState())).toBe(false);

    sys.focusSettings();
    expect(selectIsSettingsFrontmost(sys.getState())).toBe(true);

    const runtimeEvents: Array<{ windowId: string; runtimeState: string }> = [];
    sys.events.on('window.runtimeStateChanged', (payload) => {
      runtimeEvents.push({ windowId: payload.windowId, runtimeState: payload.runtimeState });
    });
    sys.minimizeAllWindows();
    expect(sys.getState().settingsOpen).toBe(true);
    expect(sys.getState().settingsMinimized).toBe(true);
    expect(selectIsSettingsFrontmost(sys.getState())).toBe(false);
    expect(sys.getState().windows[winId]?.mode).toBe('minimized');
    expect(runtimeEvents).toContainEqual({ windowId: winId, runtimeState: 'idle' });
  });

  it('dismisses active overlays when launching/focusing windows or opening Settings', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('docs')]);

    sys.setOverlay('spotlight');
    const launched = sys.launchApp('docs');
    if (!launched.ok) throw new Error('launch failed');
    expect(sys.getState().activeOverlay).toBe('none');

    sys.setOverlay('launchpad');
    sys.focusWindow(launched.value.window.id);
    expect(sys.getState().activeOverlay).toBe('none');

    sys.setOverlay('control-center');
    sys.setSettingsOpen(true);
    expect(sys.getState().activeOverlay).toBe('none');
  });

  it('atomically restores a maximized window with custom clamped bounds', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('canvas')]);
    const launched = sys.launchApp('canvas');
    if (!launched.ok) throw new Error('launch failed');
    const winId = launched.value.window.id;

    sys.maximizeWindow(winId);
    expect(sys.getState().windows[winId]?.mode).toBe('maximized');

    const restored = sys.restoreWindow(winId, {
      bounds: { x: 120, y: 80, width: 640, height: 420 },
    });
    expect(restored.ok).toBe(true);
    expect(sys.getState().windows[winId]?.mode).toBe('normal');
    expect(sys.getState().windows[winId]?.bounds).toMatchObject({
      x: 120,
      y: 80,
      width: 640,
      height: 420,
    });
  });

  it('protects dirty windows on retryApp, increments mountVersion on retry/unload-resume, and prevents windowCommandEpochs leaks', () => {
    const sys = createSystem();
    const app = makeApp('editor', {
      trustMode: 'trusted_internal',
      sandbox: { allowSameOrigin: true, allowForms: true },
      capabilities: ['window:title', 'navigation:receive'],
    });
    sys.registerCatalog([{ ...app, grantedCapabilities: ['window:title', 'navigation:receive'] }]);

    const launched = sys.launchApp('editor');
    if (!launched.ok) throw new Error('launch failed');
    const { window: win, instance: inst } = launched.value;
    expect(win.mountVersion).toBe(0);
    sys.markAppReady(inst.id);

    // Dirty protection on retryApp
    sys.setWindowDirty(win.id, true);
    const blockedRetry = sys.retryApp(inst.id, { route: '/fresh' });
    expect(blockedRetry.ok).toBe(false);
    if (!blockedRetry.ok) expect(blockedRetry.code).toBe('WINDOW_DIRTY');
    expect(sys.getState().windows[win.id]?.mountVersion).toBe(0);
    expect(sys.getState().windows[win.id]?.dirty).toBe(true);

    // Explicit force: true succeeds, clears dirty, and increments mountVersion synchronously
    const forcedRetry = sys.retryApp(inst.id, { route: '/fresh', force: true });
    expect(forcedRetry.ok).toBe(true);
    expect(sys.getState().windows[win.id]?.mountVersion).toBe(1);
    expect(sys.getState().windows[win.id]?.dirty).toBe(false);
    expect(sys.getState().windows[win.id]?.route).toBe('/fresh');

    // Unload -> resume increments mountVersion synchronously
    sys.markAppReady(inst.id);
    expect(sys.unloadWindow(win.id).ok).toBe(true);
    expect(sys.restoreWindow(win.id).ok).toBe(true);
    expect(sys.getState().windows[win.id]?.mountVersion).toBe(2);

    // Closing window then calling clearWindowCommands (simulating React unmount after Core close)
    // MUST NEVER recreate or leak windowCommandEpochs!
    sys.setWindowCommands(win.id, [{ id: 'c1', title: 'Cmd', route: '/c1' }]);
    expect(sys.closeWindow(win.id, { force: true }).ok).toBe(true);
    expect(sys.getState().windowCommandEpochs?.[win.id]).toBeUndefined();
    expect(sys.clearWindowCommands(win.id).ok).toBe(true);
    expect(Object.keys(sys.getState().windowCommandEpochs ?? {})).toEqual([]);

    // Catalog sync revoking an app with an epoch entry (even without windowCommands) prunes orphan epoch keys
    const launched2 = sys.launchApp('editor');
    if (!launched2.ok) throw new Error('launch2 failed');
    const win2Id = launched2.value.window.id;
    sys.clearWindowCommands(win2Id);
    expect(sys.getState().windowCommandEpochs?.[win2Id]).toBe(1);
    sys.registerCatalog([]);
    expect(Object.keys(sys.getState().windows)).toEqual([]);
    expect(Object.keys(sys.getState().windowCommandEpochs ?? {})).toEqual([]);
  });
});
