import { describe, expect, it } from 'vitest';
import { GrantedAppSchema, type GrantedApp } from '@swhi/system-contracts';
import {
  computeSnapZoneBounds,
  computeWorkArea,
  createSystem,
  selectFocusWindowActionState,
  selectSerializableRestoreEntries,
  selectShowDesktopActionState,
  selectVisibleWindows,
} from './index.js';

function makeApp(
  id: string,
  overrides: Partial<GrantedApp['manifest']['window']> = {}
): GrantedApp {
  return GrantedAppSchema.parse({
    enabled: true,
    revision: 1,
    grantedCapabilities: ['navigation:receive'],
    manifest: {
      schemaVersion: 1,
      id,
      name: `App ${id}`,
      description: `Test app ${id}`,
      version: '1.0.0',
      entry: `http://localhost:5199/${id}`,
      allowedOrigins: ['http://localhost:5199'],
      defaultRoute: '/',
      icon: 'icon:folder',
      category: 'productivity',
      trustMode: 'trusted_internal',
      sandbox: { allowSameOrigin: true, allowForms: true },
      capabilities: ['navigation:receive'],
      sdkVersion: { min: 1, max: 1 },
      window: {
        defaultWidth: 960,
        defaultHeight: 620,
        minWidth: 780,
        minHeight: 560,
        defaultMode: 'normal',
        resizable: true,
        maximizable: true,
        singleton: true,
        ...overrides,
      },
    },
  });
}

describe('Window split-screen snapping, side-by-side tiling, and reversible declutter', () => {
  it('computes non-overlapping 50/50 and quarter slots with 8px gap and 0px seamless modes', () => {
    const areaWithGap = computeWorkArea(
      { width: 1366, height: 768 },
      { position: 'bottom', iconSize: 56, autoHide: false },
      { tileGap: true }
    );
    expect(areaWithGap.tileGap).toBe(8);

    const left = computeSnapZoneBounds('left', areaWithGap);
    const right = computeSnapZoneBounds('right', areaWithGap);
    expect(left.x).toBe(8);
    expect(right.x).toBe(left.x + left.width + 8);
    expect(right.x + right.width).toBe(areaWithGap.width - 8);

    const seamlessArea = computeWorkArea(
      { width: 1366, height: 768 },
      { position: 'bottom', iconSize: 56, autoHide: false },
      { tileGap: false }
    );
    const sLeft = computeSnapZoneBounds('left', seamlessArea);
    const sRight = computeSnapZoneBounds('right', seamlessArea);
    expect(sLeft.x).toBe(0);
    expect(sRight.x).toBe(sLeft.width);
    expect(sLeft.width + sRight.width).toBe(seamlessArea.width);
  });

  it('preserves original free restoreBounds across snap switches, viewport resize, and session restore', () => {
    const workArea = computeWorkArea(
      { width: 1366, height: 768 },
      { position: 'bottom', iconSize: 56, autoHide: false },
      { tileGap: true }
    );
    const sys = createSystem({ initialWorkArea: workArea });
    sys.registerCatalog([makeApp('pm.app'), makeApp('files.app')]);

    const launched = sys.launchApp('pm.app');
    expect(launched.ok).toBe(true);
    if (!launched.ok) return;
    const winId = launched.value.window.id;
    const initialFreeBounds = { ...sys.getState().windows[winId]!.bounds };

    // Even with minWidth=780 on a 1366px screen, left-half snap fits cleanly without overlapping right-half
    const snappedLeft = sys.snapWindow(winId, 'left');
    expect(snappedLeft.ok).toBe(true);
    expect(sys.getState().windows[winId]!.snapZone).toBe('left');
    expect(sys.getState().windows[winId]!.bounds.width).toBeLessThan(700);
    expect(sys.getState().windows[winId]!.restoreBounds).toEqual(initialFreeBounds);

    // Switching directly from left -> top-right keeps the original free restoreBounds
    sys.snapWindow(winId, 'top-right');
    expect(sys.getState().windows[winId]!.snapZone).toBe('top-right');
    expect(sys.getState().windows[winId]!.restoreBounds).toEqual(initialFreeBounds);

    // Viewport growth recomputes snap slot dynamically; toggling tileGap=false expands edge-to-edge
    const widerArea = computeWorkArea(
      { width: 1920, height: 1080 },
      { position: 'bottom', iconSize: 56, autoHide: false },
      { tileGap: false }
    );
    sys.updateViewport(widerArea);
    expect(sys.getState().windows[winId]!.bounds.width).toBe(960);

    // Round-trip session restore preserves both snapZone and free restoreBounds
    const serialized = selectSerializableRestoreEntries(sys.getState());
    expect(serialized[0]?.snapZone).toBe('top-right');
    expect(serialized[0]?.restoreBounds).toEqual(initialFreeBounds);

    const sys2 = createSystem({ initialWorkArea: workArea });
    sys2.registerCatalog([makeApp('pm.app'), makeApp('files.app')]);
    sys2.restoreWindows(serialized);
    const restoredWin = Object.values(sys2.getState().windows)[0]!;
    expect(restoredWin.snapZone).toBe('top-right');
    expect(restoredWin.bounds).toEqual(computeSnapZoneBounds('top-right', workArea));

    // Unsnapping via restoreWindow returns to original free-floating size
    sys2.restoreWindow(restoredWin.id);
    const unsnapped = sys2.getState().windows[restoredWin.id]!;
    expect(unsnapped.snapZone).toBeUndefined();
    expect(unsnapped.bounds).toEqual(initialFreeBounds);
  });

  it('tiles top two visible resizable windows side-by-side keeping frontmost focused on the left', () => {
    const sys = createSystem({
      initialWorkArea: computeWorkArea(
        { width: 1440, height: 900 },
        { position: 'bottom', iconSize: 56, autoHide: false },
        { tileGap: true }
      ),
    });
    sys.registerCatalog([
      makeApp('pm.app'),
      makeApp('files.app'),
      makeApp('fixed.app', { resizable: false }),
    ]);

    const r1 = sys.launchApp('pm.app');
    expect(sys.tileTwoWindows().ok).toBe(false); // Only 1 window open

    const r2 = sys.launchApp('files.app');
    sys.launchApp('fixed.app'); // Non-resizable window should be ignored
    if (!r1.ok || !r2.ok) return;

    const tiled = sys.tileTwoWindows();
    expect(tiled.ok).toBe(true);
    if (!tiled.ok) return;

    // Frontmost resizable window (files.app) lands on left & stays focused; pm.app lands on right
    expect(tiled.value.leftWindowId).toBe(r2.value.window.id);
    expect(tiled.value.rightWindowId).toBe(r1.value.window.id);
    expect(sys.getState().focusedWindowId).toBe(r2.value.window.id);
    expect(sys.getState().windows[r2.value.window.id]!.snapZone).toBe('left');
    expect(sys.getState().windows[r1.value.window.id]!.snapZone).toBe('right');
  });

  it('reversibly toggles Show Desktop without disturbing already-minimized windows or dynamic commands', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('a.app'), makeApp('b.app'), makeApp('c.app')]);

    const a = sys.launchApp('a.app');
    const b = sys.launchApp('b.app');
    const c = sys.launchApp('c.app');
    if (!a.ok || !b.ok || !c.ok) return;

    // Pre-minimize A manually, snap B to left, register Spotlight command on C, and open Settings
    sys.minimizeWindow(a.value.window.id);
    sys.snapWindow(b.value.window.id, 'left');
    sys.focusWindow(c.value.window.id);
    const cmdRes = sys.setWindowCommands(c.value.window.id, [
      { id: 'new-doc', title: '新建提资单', route: '/docs/new', keywords: ['doc'] },
    ]);
    expect(cmdRes.ok).toBe(true);
    sys.setSettingsOpen(true);

    expect(selectShowDesktopActionState(sys.getState()).mode).toBe('hide');
    const hidden = sys.toggleShowDesktop();
    expect(hidden.ok && hidden.value).toEqual({ action: 'hidden', affectedCount: 3 }); // B + C + Settings
    expect(selectVisibleWindows(sys.getState())).toHaveLength(0);
    expect(sys.getState().settingsMinimized).toBe(true);
    // Dynamic Spotlight commands stay registered while idle-minimized
    expect(sys.getState().windowCommands[c.value.window.id]).toHaveLength(1);
    expect(selectShowDesktopActionState(sys.getState())).toEqual({
      mode: 'restore',
      disabled: false,
      targetCount: 3,
    });

    // Second toggle restores B (still snapped left!), C, and Settings — while A stays minimized!
    const restored = sys.toggleShowDesktop();
    expect(restored.ok && restored.value).toEqual({ action: 'restored', affectedCount: 3 });
    expect(sys.getState().windows[a.value.window.id]!.mode).toBe('minimized');
    expect(sys.getState().windows[b.value.window.id]!.mode).toBe('normal');
    expect(sys.getState().windows[b.value.window.id]!.snapZone).toBe('left');
    expect(sys.getState().windows[c.value.window.id]!.mode).toBe('normal');
    expect(sys.getState().settingsMinimized).toBe(false);

    // Invalidation invariant: hiding desktop then opening A invalidates old snapshot so next toggle hides A
    sys.toggleShowDesktop();
    sys.restoreWindow(a.value.window.id);
    expect(selectShowDesktopActionState(sys.getState()).mode).toBe('hide');
    const hideAgain = sys.toggleShowDesktop();
    expect(hideAgain.ok && hideAgain.value).toEqual({ action: 'hidden', affectedCount: 1 });
  });

  it('reversibly toggles Focus Current Window keeping the active anchor frontmost upon restore', () => {
    const sys = createSystem();
    sys.registerCatalog([makeApp('a.app'), makeApp('b.app'), makeApp('c.app')]);

    const a = sys.launchApp('a.app');
    const b = sys.launchApp('b.app');
    const c = sys.launchApp('c.app');
    if (!a.ok || !b.ok || !c.ok) return;

    expect(selectFocusWindowActionState(sys.getState())).toEqual({
      mode: 'hide-others',
      disabled: false,
      targetCount: 2,
    });

    const focused = sys.toggleFocusCurrentWindow();
    expect(focused.ok && focused.value).toEqual({ action: 'hidden-others', affectedCount: 2 });
    expect(selectVisibleWindows(sys.getState()).map((w) => w.id)).toEqual([c.value.window.id]);
    expect(selectFocusWindowActionState(sys.getState())).toEqual({
      mode: 'restore-others',
      disabled: false,
      targetCount: 2,
    });

    // Restoring brings A & B back underneath C, keeping C focused with highest zIndex
    const restored = sys.toggleFocusCurrentWindow();
    expect(restored.ok && restored.value).toEqual({ action: 'restored-others', affectedCount: 2 });
    expect(sys.getState().focusedWindowId).toBe(c.value.window.id);
    const ordered = selectVisibleWindows(sys.getState());
    expect(ordered.map((w) => w.id)).toEqual([
      a.value.window.id,
      b.value.window.id,
      c.value.window.id,
    ]);
  });
});
