import {
  WorkspaceContextRefSchema,
  type WindowId,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import type { CommandResult, CoreCommandContext } from '../core-context.js';

export interface ContextCommands {
  publishContext(windowId: WindowId, context: WorkspaceContextRef): CommandResult;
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

      store.setState({
        activeContext: {
          windowId,
          appId: win.appId,
          context: parsed.data,
          publishedAt: now(),
        },
      });
      events.emit('context.published', { windowId, appId: win.appId, context: parsed.data });
      return ok(undefined);
    },
  };
}
