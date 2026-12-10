import type { WorkArea } from '@swhi/system-contracts';
import { createApplicationCommands, type ApplicationCommands } from './applications/commands.js';
import {
  createTransientCommands,
  type TransientAppCommands,
} from './applications/transient.js';
import { createContextCommands, type ContextCommands } from './context/commands.js';
import type {
  CommandResult,
  CoreCommandContext,
  CoreErrorCode,
  LaunchAppOptions,
} from './core-context.js';
import { SystemEventBus } from './events/event-bus.js';
import { ServiceContainer } from './lifecycle/service-container.js';
import { createOverlayCommands, type OverlayCommands } from './overlays/commands.js';
import {
  createInitialSystemState,
  createSystemStore,
  type SystemState,
  type SystemStoreApi,
} from './store/system-store.js';
import { createWindowCommands, type WindowCommands } from './windows/commands.js';

export type { CommandResult, CoreErrorCode, LaunchAppOptions };

export interface CreateSystemOptions {
  initialWorkArea?: WorkArea;
  now?: () => number;
  idGenerator?: (prefix: string) => string;
  onEventListenerError?: (event: string, error: unknown) => void;
}

export interface SystemCore
  extends ApplicationCommands,
    TransientAppCommands,
    WindowCommands,
    OverlayCommands,
    ContextCommands {
  readonly store: SystemStoreApi;
  readonly events: SystemEventBus;
  readonly services: ServiceContainer;

  getState(): SystemState;
  resetSession(reason?: string): CommandResult;
}

/**
 * Pure assembler wiring the single authoritative Zustand vanilla store, event bus,
 * service container, and cohesive domain command modules (P1-01, ADR-003).
 */
export function createSystem(options: CreateSystemOptions = {}): SystemCore {
  const store = createSystemStore(options.initialWorkArea);
  const events = new SystemEventBus({
    onListenerError: options.onEventListenerError
      ? (evt, err) => options.onEventListenerError?.(evt, err)
      : undefined,
  });
  const services = new ServiceContainer();

  let seq = 0;
  const now = options.now ?? (() => Date.now());
  const nextId =
    options.idGenerator ??
    ((prefix: string) => {
      seq += 1;
      return `${prefix}-${now().toString(36)}-${seq}`;
    });

  const ctx: CoreCommandContext = {
    store,
    events,
    now,
    nextId,
    ok: <T,>(value: T): CommandResult<T> => ({ ok: true, value }),
    fail: <T = void,>(code: CoreErrorCode, message: string): CommandResult<T> => ({
      ok: false,
      code,
      message,
    }),
  };

  const applications = createApplicationCommands(ctx);
  const transient = createTransientCommands(ctx);
  const windows = createWindowCommands(ctx, applications);
  const overlays = createOverlayCommands(ctx);
  const context = createContextCommands(ctx);

  return {
    store,
    events,
    services,
    getState() {
      return store.getState();
    },
    ...applications,
    ...transient,
    ...windows,
    ...overlays,
    ...context,
    resetSession(reason = 'logout') {
      const prevWorkArea = store.getState().workArea;
      store.setState(createInitialSystemState(prevWorkArea));
      events.emit('session.reset', { reason });
      return ctx.ok(undefined);
    },
  };
}
