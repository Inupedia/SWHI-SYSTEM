import type { OverlayKind } from '../events/event-bus.js';
import type { CommandResult, CoreCommandContext } from '../core-context.js';

export interface OverlayCommands {
  setOverlay(overlay: OverlayKind): CommandResult;
  toggleOverlay(overlay: Exclude<OverlayKind, 'none'>): CommandResult;
  setSettingsOpen(open: boolean): CommandResult;
  setSettingsMinimized(minimized: boolean): CommandResult;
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
      store.setState({ settingsOpen: open, settingsMinimized: false });
      return ok(undefined);
    },

    setSettingsMinimized(minimized) {
      const state = store.getState();
      if (!state.settingsOpen) return ok(undefined);
      store.setState({ settingsMinimized: minimized });
      return ok(undefined);
    },
  };

  return commands;
}
