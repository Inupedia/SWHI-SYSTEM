import {
  SafeRelativeRouteSchema,
  SetSpotlightCommandsPayloadSchema,
  type SpotlightCommandItemInput,
  type WindowId,
} from '@swhi/system-contracts';
import type { CommandResult, CoreCommandContext } from '../core-context.js';

export interface WindowMetadataCommands {
  setWindowTitle(windowId: WindowId, title: string): CommandResult;
  setWindowRoute(windowId: WindowId, route: string): CommandResult;
  setWindowDirty(windowId: WindowId, dirty: boolean): CommandResult;
  setWindowCommands(windowId: WindowId, commands: SpotlightCommandItemInput[]): CommandResult;
  clearWindowCommands(windowId: WindowId): CommandResult;
}

export function createWindowMetadataCommands(ctx: CoreCommandContext): WindowMetadataCommands {
  const { store, events, ok, fail } = ctx;

  return {
    setWindowTitle(windowId, title) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      const trimmed = title.trim().slice(0, 120);
      if (!trimmed) return ok(undefined);
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, title: trimmed } },
      });
      events.emit('window.titleChanged', { windowId, title: trimmed });
      return ok(undefined);
    },

    setWindowRoute(windowId, route) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      const parsed = SafeRelativeRouteSchema.safeParse(route);
      if (!parsed.success) {
        return fail('INVALID_ROUTE', parsed.error.issues[0]?.message ?? 'Invalid route');
      }
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, route: parsed.data } },
      });
      events.emit('window.routeChanged', { windowId, appId: win.appId, route: parsed.data });
      return ok(undefined);
    },

    setWindowDirty(windowId, dirty) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      store.setState({
        windows: { ...state.windows, [windowId]: { ...win, dirty } },
      });
      return ok(undefined);
    },

    setWindowCommands(windowId, commands) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (win.runtimeState === 'unloaded') {
        return fail('ACTION_NOT_ALLOWED', `Window "${windowId}" is unloaded`);
      }
      const catalogEntry = state.catalog[win.appId];
      if (catalogEntry) {
        const trustMode = catalogEntry.manifest.trustMode ?? 'trusted_internal';
        if (
          !catalogEntry.enabled ||
          trustMode !== 'trusted_internal' ||
          !catalogEntry.grantedCapabilities.includes('navigation:receive')
        ) {
          return fail(
            'ACTION_NOT_ALLOWED',
            `App "${win.appId}" is not authorized for dynamic Spotlight commands`
          );
        }
      }
      const parsed = SetSpotlightCommandsPayloadSchema.safeParse({ commands });
      if (!parsed.success) {
        return fail(
          'INVALID_ARGUMENT',
          parsed.error.issues[0]?.message ?? 'Invalid spotlight commands'
        );
      }
      store.setState({
        windowCommands: { ...state.windowCommands, [windowId]: parsed.data.commands },
      });
      return ok(undefined);
    },

    clearWindowCommands(windowId) {
      const state = store.getState();
      const hasWindow = Boolean(state.windows[windowId]);
      const hasCommands = Object.prototype.hasOwnProperty.call(state.windowCommands, windowId);
      const hasEpoch = Object.prototype.hasOwnProperty.call(
        state.windowCommandEpochs ?? {},
        windowId
      );
      if (!hasWindow) {
        if (!hasCommands && !hasEpoch) return ok(undefined);
        const nextWindowCommands = { ...state.windowCommands };
        delete nextWindowCommands[windowId];
        const nextWindowCommandEpochs = { ...(state.windowCommandEpochs ?? {}) };
        delete nextWindowCommandEpochs[windowId];
        store.setState({
          windowCommands: nextWindowCommands,
          windowCommandEpochs: nextWindowCommandEpochs,
        });
        return ok(undefined);
      }
      const nextWindowCommands = { ...state.windowCommands };
      delete nextWindowCommands[windowId];
      const nextWindowCommandEpochs = {
        ...(state.windowCommandEpochs ?? {}),
        [windowId]: (state.windowCommandEpochs?.[windowId] ?? 0) + 1,
      };
      store.setState({
        windowCommands: nextWindowCommands,
        windowCommandEpochs: nextWindowCommandEpochs,
      });
      return ok(undefined);
    },
  };
}
