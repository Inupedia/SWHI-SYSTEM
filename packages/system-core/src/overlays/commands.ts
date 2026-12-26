import type { OverlayKind } from '../events/event-bus.js';
import {
  findHighestVisibleWindowId,
  type CommandResult,
  type CoreCommandContext,
} from '../core-context.js';

export interface OverlayCommands {
  setOverlay(overlay: OverlayKind): CommandResult;
  toggleOverlay(overlay: Exclude<OverlayKind, 'none'>): CommandResult;
  setSettingsOpen(open: boolean): CommandResult;
  setSettingsMinimized(minimized: boolean): CommandResult;
  focusSettings(): CommandResult;
}

export function createOverlayCommands(ctx: CoreCommandContext): OverlayCommands {
  const { store, events, ok } = ctx;

  const commands: OverlayCommands = {
    setOverlay(overlay) {
      const state = store.getState();
      if (state.activeOverlay === overlay) return ok(undefined);
      store.setState({ activeOverlay: overlay });
      events.emit('overlay.changed', { overlay });
      return ok(undefined);
    },

    toggleOverlay(overlay) {
      const current = store.getState().activeOverlay;
      return commands.setOverlay(current === overlay ? 'none' : overlay);
    },

    setSettingsOpen(open) {
      const state = store.getState();
      if (open) {
        const zIndex = state.nextZIndex + 1;
        const overlayChanged = state.activeOverlay !== 'none';
        const prevFocused = state.focusedWindowId;
        store.setState({
          settingsOpen: true,
          settingsMinimized: false,
          settingsZIndex: zIndex,
          nextZIndex: zIndex,
          focusedWindowId: null,
          activeOverlay: 'none',
          declutterSnapshot: null,
        });
        if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
        if (prevFocused !== null) events.emit('window.focused', { windowId: null });
        return ok(undefined);
      }

      const nextFocused = state.focusedWindowId ?? findHighestVisibleWindowId(state.windows);
      const prevSnap = state.declutterSnapshot;
      const nextSnap = !prevSnap
        ? null
        : prevSnap.kind === 'focus-current' && prevSnap.anchorId === '__settings'
          ? null
          : prevSnap.minimizedSettings
            ? prevSnap.minimizedWindowIds.length > 0
              ? { ...prevSnap, minimizedSettings: false }
              : null
            : prevSnap;

      store.setState({
        settingsOpen: false,
        settingsMinimized: false,
        focusedWindowId: nextFocused,
        declutterSnapshot: nextSnap,
      });
      if (nextFocused !== state.focusedWindowId) {
        events.emit('window.focused', { windowId: nextFocused });
      }
      return ok(undefined);
    },

    setSettingsMinimized(minimized) {
      const state = store.getState();
      if (!state.settingsOpen) return ok(undefined);
      if (minimized) {
        const nextFocused = state.focusedWindowId ?? findHighestVisibleWindowId(state.windows);
        const prevSnap = state.declutterSnapshot;
        const nextSnap =
          prevSnap?.kind === 'focus-current' && prevSnap.anchorId === '__settings'
            ? null
            : (prevSnap ?? null);
        store.setState({
          settingsMinimized: true,
          focusedWindowId: nextFocused,
          declutterSnapshot: nextSnap,
        });
        if (nextFocused !== state.focusedWindowId) {
          events.emit('window.focused', { windowId: nextFocused });
        }
        return ok(undefined);
      }
      return commands.focusSettings();
    },

    focusSettings() {
      const state = store.getState();
      if (!state.settingsOpen) return ok(undefined);
      const zIndex = state.nextZIndex + 1;
      const overlayChanged = state.activeOverlay !== 'none';
      const prevFocused = state.focusedWindowId;
      store.setState({
        settingsMinimized: false,
        settingsZIndex: zIndex,
        nextZIndex: zIndex,
        focusedWindowId: null,
        activeOverlay: 'none',
        declutterSnapshot: null,
      });
      if (overlayChanged) events.emit('overlay.changed', { overlay: 'none' });
      if (prevFocused !== null) events.emit('window.focused', { windowId: null });
      return ok(undefined);
    },
  };

  return commands;
}
