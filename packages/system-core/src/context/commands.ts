import {
  WorkspaceContextRefSchema,
  type WindowId,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import type { CommandResult, CoreCommandContext } from '../core-context.js';
import { CONTEXT_CONSUMER_APP_IDS, type ActiveContextRecord } from '../store/system-store.js';

export interface ContextCommands {
  publishContext(windowId: WindowId, context: WorkspaceContextRef): CommandResult;
  clearContext(windowId: WindowId): CommandResult;
}

export function createContextCommands(ctx: CoreCommandContext): ContextCommands {
  const { store, events, now, ok, fail } = ctx;

  return {
    publishContext(windowId, context) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      const parsed = WorkspaceContextRefSchema.safeParse(context);
      if (!parsed.success) {
        return fail('INVALID_CONTEXT', parsed.error.issues[0]?.message ?? 'Invalid context');
      }

      const record: ActiveContextRecord = {
        windowId,
        appId: win.appId,
        context: parsed.data,
        publishedAt: now(),
      };
      const nextWindowContexts = {
        ...(state.windowContexts ?? {}),
        [windowId]: record,
      };
      const shouldPromoteBusiness =
        !CONTEXT_CONSUMER_APP_IDS.has(win.appId) &&
        (state.focusedWindowId === windowId ||
          state.lastBusinessContext?.windowId === windowId ||
          !state.lastBusinessContext);

      store.setState({
        windowContexts: nextWindowContexts,
        ...(shouldPromoteBusiness ? { lastBusinessContext: record } : {}),
      });
      events.emit('context.published', { windowId, appId: win.appId, context: parsed.data });
      return ok(undefined);
    },

    clearContext(windowId) {
      const state = store.getState();
      const win = state.windows[windowId];
      if (!win) return fail('WINDOW_NOT_FOUND', `Window "${windowId}" not found`);
      if (!state.windowContexts?.[windowId]) return ok(undefined);

      const nextWindowContexts = { ...(state.windowContexts ?? {}) };
      delete nextWindowContexts[windowId];
      store.setState({ windowContexts: nextWindowContexts });
      events.emit('context.cleared', { windowId, appId: win.appId });
      return ok(undefined);
    },
  };
}
