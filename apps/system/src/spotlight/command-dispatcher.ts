import {
  SafeRelativeRouteSchema,
  type AppId,
  type InstanceId,
  type SpotlightCommandResultPayload,
  type SpotlightCommandTarget,
  type SpotlightExecuteCommandEvent,
  type SpotlightExecutionErrorCode,
  type SpotlightTargetPolicy,
  type WindowId,
} from '@swhi/system-contracts';
import {
  validateSpotlightCommandExecution,
  type SpotlightExecutionRequest,
  type SpotlightSessionStatus,
  type SystemCore,
} from '@swhi/system-core';
import type {
  HostBridgeConnectionState,
  InvokeSpotlightCommandOptions,
} from '../application-host/host-rpc-bridge';

export type SpotlightWindowExecutor = (
  invocation: SpotlightExecuteCommandEvent,
  options?: number | InvokeSpotlightCommandOptions
) => Promise<SpotlightCommandResultPayload>;

export interface RegisterExecutorLifecycleOptions {
  getConnectionState?: () => HostBridgeConnectionState;
  waitForProbeSettlement?: (options?: {
    signal?: AbortSignal;
  }) => Promise<HostBridgeConnectionState>;
  deliverUnverifiedRoute?: (route: string) => boolean;
}

export interface RegisteredExecutorEntry {
  instanceId: InstanceId;
  generation: number;
  bridgeToken: string;
  invoke: SpotlightWindowExecutor;
  getConnectionState: () => HostBridgeConnectionState;
  waitForProbeSettlement: (options?: {
    signal?: AbortSignal;
  }) => Promise<HostBridgeConnectionState>;
  deliverUnverifiedRoute?: (route: string) => boolean;
}

let registryBridgeSeq = 0;

/**
 * Host-side registry mapping mounted App windows/instances to their live
 * authenticated HostRpcBridge command invokers and explicit connection lifecycle state.
 *
 * Each registration receives a globally unique, non-reusable `bridgeToken` so that
 * reloading an iframe or recreating a bridge under the same `windowId`/`instanceId`
 * immediately invalidates any prior Spotlight input session.
 */
export class SpotlightCommandRegistry {
  private readonly entries = new Map<WindowId, RegisteredExecutorEntry>();
  private readonly listeners = new Set<() => void>();
  private version = 0;

  private notify(): void {
    this.version += 1;
    this.listeners.forEach((l) => l());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getVersion = (): number => this.version;

  register(
    windowId: WindowId,
    instanceId: InstanceId,
    generation: number,
    invoke: SpotlightWindowExecutor,
    bridgeToken?: string,
    lifecycle?: RegisterExecutorLifecycleOptions
  ): () => void {
    const token = bridgeToken ?? `reg-bridge-${++registryBridgeSeq}`;
    const getConnectionState = lifecycle?.getConnectionState ?? (() => 'READY');
    const waitForProbeSettlement =
      lifecycle?.waitForProbeSettlement ?? (() => Promise.resolve(getConnectionState()));
    this.entries.set(windowId, {
      instanceId,
      generation,
      bridgeToken: token,
      invoke,
      getConnectionState,
      waitForProbeSettlement,
      deliverUnverifiedRoute: lifecycle?.deliverUnverifiedRoute,
    });
    this.notify();
    return () => {
      this.unregister(windowId, token);
    };
  }

  unregister(windowId: WindowId, generationOrToken?: number | string): void {
    const existing = this.entries.get(windowId);
    if (!existing) return;
    if (typeof generationOrToken === 'string' && existing.bridgeToken !== generationOrToken) {
      return;
    }
    if (typeof generationOrToken === 'number' && existing.generation !== generationOrToken) {
      return;
    }
    this.entries.delete(windowId);
    this.notify();
  }

  notifyStateChanged(windowId: WindowId, bridgeToken?: string): void {
    const existing = this.entries.get(windowId);
    if (!existing) return;
    if (bridgeToken !== undefined && existing.bridgeToken !== bridgeToken) return;
    this.notify();
  }

  getEntry(
    windowId: WindowId,
    instanceId: InstanceId,
    expectedBridgeToken?: string
  ): RegisteredExecutorEntry | null {
    const entry = this.entries.get(windowId);
    if (!entry || entry.instanceId !== instanceId) return null;
    if (expectedBridgeToken !== undefined && entry.bridgeToken !== expectedBridgeToken) {
      return null;
    }
    return entry;
  }

  get(
    windowId: WindowId,
    instanceId: InstanceId,
    expectedBridgeToken?: string
  ): SpotlightWindowExecutor | null {
    return this.getEntry(windowId, instanceId, expectedBridgeToken)?.invoke ?? null;
  }

  getBridgeToken(windowId: WindowId, instanceId: InstanceId): string | undefined {
    const entry = this.entries.get(windowId);
    if (!entry || entry.instanceId !== instanceId) return undefined;
    return entry.bridgeToken;
  }

  getConnectionState(
    windowId: WindowId,
    instanceId: InstanceId
  ): HostBridgeConnectionState | null {
    const entry = this.entries.get(windowId);
    if (!entry || entry.instanceId !== instanceId) return null;
    return entry.getConnectionState();
  }

  clear(): void {
    if (this.entries.size === 0) return;
    this.entries.clear();
    this.notify();
  }
}

export const defaultSpotlightRegistry = new SpotlightCommandRegistry();

export function registerSpotlightWindowExecutor(
  windowId: WindowId,
  instanceId: InstanceId,
  generation: number,
  invoke: SpotlightWindowExecutor,
  bridgeToken?: string,
  lifecycle?: RegisterExecutorLifecycleOptions
): () => void {
  return defaultSpotlightRegistry.register(
    windowId,
    instanceId,
    generation,
    invoke,
    bridgeToken,
    lifecycle
  );
}

export function unregisterSpotlightWindowExecutor(
  windowId: WindowId,
  generationOrToken?: number | string
): void {
  defaultSpotlightRegistry.unregister(windowId, generationOrToken);
}

export function notifySpotlightBridgeStateChanged(
  windowId: WindowId,
  bridgeToken?: string
): void {
  defaultSpotlightRegistry.notifyStateChanged(windowId, bridgeToken);
}

export function resetSpotlightWindowExecutors(): void {
  defaultSpotlightRegistry.clear();
}

export type SpotlightCommandRecoveryAction =
  | {
      kind: 'dirty_reload';
      source: 'manifest' | 'instance';
      appId: AppId;
      commandId: string;
      instanceId: InstanceId;
      windowId: WindowId;
      route?: string;
      dirty: true;
      commandEpoch?: number;
      bridgeToken?: string;
      lockedRequiredPermission?: string;
      lockedTarget?: SpotlightCommandTarget;
      targetPolicy?: SpotlightTargetPolicy;
    }
  | {
      kind: 'unverified_legacy';
      source: 'manifest' | 'instance';
      appId: AppId;
      commandId: string;
      instanceId: InstanceId;
      windowId: WindowId;
      route?: string;
      dirty: boolean;
      commandEpoch?: number;
      bridgeToken?: string;
      lockedRequiredPermission?: string;
      lockedTarget?: SpotlightCommandTarget;
      targetPolicy?: SpotlightTargetPolicy;
    };

export type SpotlightCommandExecutionOutcome =
  | {
      ok: true;
      status: 'accepted' | 'draft_ready' | 'retrying';
      route?: string;
      message?: string;
      targetLabel?: string;
    }
  | {
      ok: false;
      code: SpotlightExecutionErrorCode;
      message: string;
      recovery?: SpotlightCommandRecoveryAction;
    };

export interface ExecuteSpotlightCommandOptions {
  core: SystemCore;
  request: SpotlightExecutionRequest;
  sessionLocked?: boolean;
  isSessionLocked?: () => boolean;
  getSessionStatus?: () => SpotlightSessionStatus;
  registry?: SpotlightCommandRegistry;
  invocationTimeoutMs?: number;
  signal?: AbortSignal;
}

let invocationSeq = 0;
function createInvocationId(): string {
  invocationSeq += 1;
  return `spot-${Date.now().toString(36)}-${invocationSeq}`;
}

/**
 * Unified Host command executor for Spotlight V1:
 * - Uses the explicit HostRpcBridge connection lifecycle state machine
 *   (`STARTING | READY | PROBING | UNRESPONSIVE | UNVERIFIED | DISCONNECTED | DISPOSED`)
 * - Never remounts a `STARTING`, `PROBING`, or `UNRESPONSIVE` singleton
 * - Protects `dirty` unsaved window state before any reload (`DIRTY_CONFIRMATION_REQUIRED`)
 * - Moves all async connection probe waits BEFORE final synchronous Core re-validation so
 *   live command revocation, target policy, epoch, capability, and permission checks run
 *   synchronously right before delivery to `MessagePort`
 * - Applies the same connection gate & synchronous final validation to BOTH dynamic `navigate`
 *   and dynamic `draft` commands
 */
export async function executeSpotlightCommand(
  options: ExecuteSpotlightCommandOptions
): Promise<SpotlightCommandExecutionOutcome> {
  const {
    core,
    request,
    registry = defaultSpotlightRegistry,
    invocationTimeoutMs = 5_000,
    signal,
  } = options;

  if (signal?.aborted) {
    return {
      ok: false,
      code: 'REJECTED',
      message: '命令调用已取消',
    };
  }

  const startedInSpotlight = core.getState().activeOverlay === 'spotlight';

  const resolveSessionAuth = (): {
    sessionLocked: boolean;
    sessionStatus?: SpotlightSessionStatus;
  } => {
    const status = options.getSessionStatus?.();
    const locked = options.isSessionLocked?.() ?? options.sessionLocked ?? status === 'locked';
    return {
      sessionLocked: locked,
      sessionStatus: status,
    };
  };

  const initialValidation = validateSpotlightCommandExecution(core.getState(), {
    ...request,
    ...resolveSessionAuth(),
  });
  if (!initialValidation.ok) {
    return {
      ok: false,
      code: initialValidation.code,
      message: initialValidation.message,
    };
  }

  // 1. Static manifest command: respect explicit lifecycle state machine & dirty protection
  if (initialValidation.source === 'manifest') {
    if (initialValidation.app.manifest.window.singleton) {
      const preState = core.getState();
      const preWin = Object.values(preState.windows).find(
        (w) => w.appId === initialValidation.app.manifest.id
      );
      const preInst = preWin ? preState.instances[preWin.instanceId] : undefined;
      if (preInst?.status === 'stopping') {
        return {
          ok: false,
          code: 'INSTANCE_UNAVAILABLE',
          message: `应用「${initialValidation.app.manifest.name}」正在关闭，请稍后再试`,
        };
      }

      // If the singleton bridge is currently in bounded Phase-1 PROBING after an unknown `load`,
      // await probe settlement BEFORE deciding delivery vs pause — NEVER remount during PROBING!
      if (preWin && preInst && preWin.runtimeState !== 'unloaded') {
        const preEntry = registry.getEntry(preWin.id, preInst.id);
        if (preEntry && preEntry.getConnectionState() === 'PROBING') {
          await preEntry.waitForProbeSettlement({ signal });
        }
      }
    }

    // Final synchronous post-wait guard & validation for static manifest command
    if (signal?.aborted) {
      return {
        ok: false,
        code: 'REJECTED',
        message: '命令调用已取消',
      };
    }
    if (startedInSpotlight && core.getState().activeOverlay !== 'spotlight') {
      return {
        ok: false,
        code: 'REJECTED',
        message: 'Spotlight 已关闭或切换，已取消本次执行',
      };
    }

    const finalStaticValidation = validateSpotlightCommandExecution(core.getState(), {
      ...request,
      ...resolveSessionAuth(),
    });
    if (!finalStaticValidation.ok || finalStaticValidation.source !== 'manifest') {
      return {
        ok: false,
        code: finalStaticValidation.ok ? 'COMMAND_REVOKED' : finalStaticValidation.code,
        message: finalStaticValidation.ok
          ? '该静态命令已不可用，已阻止执行'
          : finalStaticValidation.message,
      };
    }

    if (finalStaticValidation.app.manifest.window.singleton) {
      const currentState = core.getState();
      const existingWin = Object.values(currentState.windows).find(
        (w) => w.appId === finalStaticValidation.app.manifest.id
      );
      const existingInst = existingWin ? currentState.instances[existingWin.instanceId] : undefined;

      if (existingInst?.status === 'stopping') {
        return {
          ok: false,
          code: 'INSTANCE_UNAVAILABLE',
          message: `应用「${finalStaticValidation.app.manifest.name}」正在关闭，请稍后再试`,
        };
      }

      if (existingInst && existingWin && existingWin.runtimeState !== 'unloaded') {
        const isFailed = existingInst.status === 'failed' || existingWin.status === 'failed';
        const bridgeEntry = registry.getEntry(existingWin.id, existingInst.id);
        const connState = bridgeEntry?.getConnectionState() ?? null;

        // Confirmed dead/failed singleton -> reload ONLY with dirty protection
        if (isFailed || connState === 'DISCONNECTED' || connState === 'DISPOSED') {
          if (existingWin.dirty && !request.allowDirtyReload) {
            return {
              ok: false,
              code: 'DIRTY_CONFIRMATION_REQUIRED',
              message: `应用「${finalStaticValidation.app.manifest.name}」包含未保存内容，重新加载将丢失未保存更改；请确认后再重新加载。`,
              recovery: {
                kind: 'dirty_reload',
                source: 'manifest',
                appId: finalStaticValidation.app.manifest.id,
                commandId: request.commandId,
                instanceId: existingInst.id,
                windowId: existingWin.id,
                route: finalStaticValidation.route,
                dirty: true,
              },
            };
          }
          const retried = core.retryApp(existingInst.id, {
            route: finalStaticValidation.route,
            force: request.allowDirtyReload,
          });
          if (!retried.ok) {
            if (retried.code === 'WINDOW_DIRTY') {
              return {
                ok: false,
                code: 'DIRTY_CONFIRMATION_REQUIRED',
                message: `应用「${finalStaticValidation.app.manifest.name}」包含未保存内容，请确认后再重新加载。`,
                recovery: {
                  kind: 'dirty_reload',
                  source: 'manifest',
                  appId: finalStaticValidation.app.manifest.id,
                  commandId: request.commandId,
                  instanceId: existingInst.id,
                  windowId: existingWin.id,
                  route: finalStaticValidation.route,
                  dirty: true,
                },
              };
            }
            return {
              ok: false,
              code: 'INSTANCE_UNAVAILABLE',
              message: retried.message,
            };
          }
          return {
            ok: true,
            status: 'retrying',
            route: finalStaticValidation.route,
            message: `应用「${finalStaticValidation.app.manifest.name}」正在重试恢复并打开目标页面`,
          };
        }

        // Slow / probing singleton -> NEVER remount! Pause delivery and keep panel + unsaved content intact.
        if (connState === 'PROBING' || connState === 'UNRESPONSIVE') {
          return {
            ok: false,
            code: 'INSTANCE_UNAVAILABLE',
            message: `应用「${finalStaticValidation.app.manifest.name}」连接正在核验或响应缓慢，已保留当前页面内容，请稍后再试`,
          };
        }

        // Legacy SDK (`!supportsLivenessPing`) after unknown `load`: cannot auto-prove liveness.
        // Never close Spotlight pretending success; require explicit user choice (reload or continue).
        if (connState === 'UNVERIFIED') {
          if (request.unverifiedLegacyAction === 'reload') {
            if (existingWin.dirty && !request.allowDirtyReload) {
              return {
                ok: false,
                code: 'DIRTY_CONFIRMATION_REQUIRED',
                message: `应用「${finalStaticValidation.app.manifest.name}」包含未保存内容，重新加载将丢失未保存更改；请确认后再重新加载。`,
                recovery: {
                  kind: 'dirty_reload',
                  source: 'manifest',
                  appId: finalStaticValidation.app.manifest.id,
                  commandId: request.commandId,
                  instanceId: existingInst.id,
                  windowId: existingWin.id,
                  route: finalStaticValidation.route,
                  dirty: true,
                },
              };
            }
            const retried = core.retryApp(existingInst.id, {
              route: finalStaticValidation.route,
              force: request.allowDirtyReload,
            });
            if (!retried.ok) {
              return {
                ok: false,
                code: retried.code === 'WINDOW_DIRTY' ? 'DIRTY_CONFIRMATION_REQUIRED' : 'INSTANCE_UNAVAILABLE',
                message: retried.message,
              };
            }
            return {
              ok: true,
              status: 'retrying',
              route: finalStaticValidation.route,
              message: `应用「${finalStaticValidation.app.manifest.name}」正在重新加载并打开目标页面`,
            };
          }

          if (request.unverifiedLegacyAction === 'continue') {
            const launched = core.launchApp(finalStaticValidation.app.manifest.id, {
              route: finalStaticValidation.route,
            });
            if (!launched.ok) {
              return {
                ok: false,
                code: launched.code === 'APP_DISABLED' ? 'APP_DISABLED' : 'APP_UNAUTHORIZED',
                message: launched.message,
              };
            }
            if (finalStaticValidation.route) {
              bridgeEntry?.deliverUnverifiedRoute?.(finalStaticValidation.route);
            }
            return {
              ok: true,
              status: 'accepted',
              route: finalStaticValidation.route,
            };
          }

          return {
            ok: false,
            code: 'INSTANCE_UNAVAILABLE',
            message: `应用「${finalStaticValidation.app.manifest.name}」使用旧版 SDK 且页面刚发生加载，无法自动探测连接是否存活；可选择重新加载恢复或继续尝试直接跳转（升级新版 SDK 可自动检测）。`,
            recovery: {
              kind: 'unverified_legacy',
              source: 'manifest',
              appId: finalStaticValidation.app.manifest.id,
              commandId: request.commandId,
              instanceId: existingInst.id,
              windowId: existingWin.id,
              route: finalStaticValidation.route,
              dirty: existingWin.dirty,
            },
          };
        }

        // `STARTING` or `READY`: fall through to `core.launchApp` (never remounts STARTING!)
      }
    }

    const launched = core.launchApp(finalStaticValidation.app.manifest.id, {
      route: finalStaticValidation.route,
    });
    if (!launched.ok) {
      return {
        ok: false,
        code: launched.code === 'APP_DISABLED' ? 'APP_DISABLED' : 'APP_UNAUTHORIZED',
        message: launched.message,
      };
    }
    return {
      ok: true,
      status: 'accepted',
      route: finalStaticValidation.route,
    };
  }

  // 2 & 3. Dynamic instance commands (BOTH `navigate` AND `draft` share the exact same pre-delivery gate!)
  if (request.source !== 'instance') {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: '无效的动态命令请求来源',
    };
  }
  const instanceRequest = request;
  const initialWin = initialValidation.window;
  const initialInst = initialValidation.instance;
  if (!initialWin || !initialInst) {
    return {
      ok: false,
      code: 'INSTANCE_CLOSED',
      message: '应用实例已关闭，无法执行动态命令',
    };
  }

  const expectedBridgeToken = instanceRequest.bridgeToken;
  const initialBridgeEntry = registry.getEntry(initialWin.id, initialInst.id, expectedBridgeToken);
  if (!initialBridgeEntry) {
    return {
      ok: false,
      code: expectedBridgeToken !== undefined ? 'INSTANCE_CLOSED' : 'INSTANCE_UNAVAILABLE',
      message:
        expectedBridgeToken !== undefined
          ? `应用「${initialValidation.app.manifest.name}」页面已重新加载或连接已重置，动态命令已失效`
          : `应用「${initialValidation.app.manifest.name}」通信通道未就绪，已阻止执行`,
    };
  }

  const lockedBridgeToken = initialBridgeEntry.bridgeToken;

  // Step A: Perform ANY async connection probe wait BEFORE the final synchronous Core validation.
  if (initialBridgeEntry.getConnectionState() === 'PROBING') {
    await initialBridgeEntry.waitForProbeSettlement({ signal });
  }

  // Step B: FINAL SYNCHRONOUS VALIDATION (zero `await` between this block and port delivery!)
  if (signal?.aborted) {
    return {
      ok: false,
      code: 'REJECTED',
      message: '命令调用已取消',
    };
  }
  if (startedInSpotlight && core.getState().activeOverlay !== 'spotlight') {
    return {
      ok: false,
      code: 'REJECTED',
      message: 'Spotlight 已关闭或切换，已取消本次执行',
    };
  }

  const liveBridgeEntry = registry.getEntry(initialWin.id, initialInst.id, lockedBridgeToken);
  if (!liveBridgeEntry) {
    return {
      ok: false,
      code: 'INSTANCE_CLOSED',
      message: `应用「${initialValidation.app.manifest.name}」页面已重新加载或连接已重置，动态命令已失效`,
    };
  }

  const liveConnState = liveBridgeEntry.getConnectionState();
  if (liveConnState === 'DISCONNECTED' || liveConnState === 'DISPOSED') {
    return {
      ok: false,
      code: 'INSTANCE_CLOSED',
      message: `应用「${initialValidation.app.manifest.name}」页面已重新加载或连接已断开，动态命令已失效`,
    };
  }
  if (liveConnState === 'PROBING' || liveConnState === 'UNRESPONSIVE') {
    return {
      ok: false,
      code: 'INSTANCE_UNAVAILABLE',
      message: `应用「${initialValidation.app.manifest.name}」连接正在核验或响应缓慢，已保留当前输入，请稍后重试`,
    };
  }
  if (liveConnState === 'STARTING') {
    return {
      ok: false,
      code: 'INSTANCE_UNAVAILABLE',
      message: `应用「${initialValidation.app.manifest.name}」尚未完成连接就绪，请稍后重试`,
    };
  }

  // Re-run authoritative Core validation synchronously RIGHT BEFORE delivery:
  // checks session auth/lock, catalog grant, window/instance liveness, epoch, liveCmd existence
  // (catches command revocation ACK during probe wait!), permissions, target lock/policy & input.
  const finalValidation = validateSpotlightCommandExecution(core.getState(), {
    ...request,
    ...resolveSessionAuth(),
  });
  if (!finalValidation.ok) {
    return {
      ok: false,
      code: finalValidation.code,
      message: finalValidation.message,
    };
  }
  const win = finalValidation.window;
  const inst = finalValidation.instance;
  if (!win || !inst) {
    return {
      ok: false,
      code: 'INSTANCE_CLOSED',
      message: '应用实例已关闭，无法执行动态命令',
    };
  }

  if (liveConnState === 'UNVERIFIED') {
    if (finalValidation.mode === 'draft') {
      return {
        ok: false,
        code: 'INSTANCE_UNAVAILABLE',
        message: `应用「${finalValidation.app.manifest.name}」使用旧版 SDK 且连接待核实，无法执行草稿命令`,
      };
    }
    if (instanceRequest.unverifiedLegacyAction === 'reload') {
      if (win.dirty && !instanceRequest.allowDirtyReload) {
        return {
          ok: false,
          code: 'DIRTY_CONFIRMATION_REQUIRED',
          message: `应用「${finalValidation.app.manifest.name}」包含未保存内容，重新加载将丢失未保存更改；请确认后再重新加载。`,
          recovery: {
            kind: 'dirty_reload',
            source: 'instance',
            appId: finalValidation.app.manifest.id,
            commandId: instanceRequest.commandId,
            instanceId: inst.id,
            windowId: win.id,
            route: finalValidation.route,
            dirty: true,
            commandEpoch: instanceRequest.commandEpoch,
            bridgeToken: lockedBridgeToken,
            lockedRequiredPermission: instanceRequest.lockedRequiredPermission,
            lockedTarget: instanceRequest.lockedTarget,
            targetPolicy: instanceRequest.targetPolicy,
          },
        };
      }
      const retried = core.retryApp(inst.id, {
        route: finalValidation.route,
        force: instanceRequest.allowDirtyReload,
      });
      if (!retried.ok) {
        return {
          ok: false,
          code: retried.code === 'WINDOW_DIRTY' ? 'DIRTY_CONFIRMATION_REQUIRED' : 'INSTANCE_UNAVAILABLE',
          message: retried.message,
        };
      }
      return {
        ok: true,
        status: 'retrying',
        route: finalValidation.route,
        message: `应用「${finalValidation.app.manifest.name}」正在重新加载并打开目标页面`,
      };
    }
    if (instanceRequest.unverifiedLegacyAction !== 'continue') {
      return {
        ok: false,
        code: 'INSTANCE_UNAVAILABLE',
        message: `应用「${finalValidation.app.manifest.name}」使用旧版 SDK 且页面刚发生加载，无法自动探测连接是否存活；可选择重新加载恢复或继续尝试直接跳转（升级新版 SDK 可自动检测）。`,
        recovery: {
          kind: 'unverified_legacy',
          source: 'instance',
          appId: finalValidation.app.manifest.id,
          commandId: instanceRequest.commandId,
          instanceId: inst.id,
          windowId: win.id,
          route: finalValidation.route,
          dirty: win.dirty,
          commandEpoch: instanceRequest.commandEpoch,
          bridgeToken: lockedBridgeToken,
          lockedRequiredPermission: instanceRequest.lockedRequiredPermission,
          lockedTarget: instanceRequest.lockedTarget,
          targetPolicy: instanceRequest.targetPolicy,
        },
      };
    }
  } else if (liveConnState !== 'READY') {
    return {
      ok: false,
      code: 'INSTANCE_UNAVAILABLE',
      message: `应用「${finalValidation.app.manifest.name}」当前连接未就绪，已阻止执行`,
    };
  }

  // Step C-1: Dynamic navigate command (synchronous delivery after unified gate + final validation)
  if (finalValidation.mode === 'navigate') {
    if (win.mode === 'minimized') {
      core.restoreWindow(win.id);
    } else {
      core.focusWindow(win.id);
    }
    if (finalValidation.route) {
      core.setWindowRoute(win.id, finalValidation.route);
      if (liveConnState === 'UNVERIFIED') {
        liveBridgeEntry.deliverUnverifiedRoute?.(finalValidation.route);
      }
    }
    if (core.getState().activeOverlay === 'spotlight') {
      core.setOverlay('none');
    }
    return {
      ok: true,
      status: 'accepted',
      route: finalValidation.route,
    };
  }

  // Step C-2: Dynamic draft command (synchronous dispatch to MessagePort immediately after final validation!)
  const inputText = request.source === 'instance' ? (request.inputText ?? '').trim() : '';
  const invocation: SpotlightExecuteCommandEvent = {
    invocationId: createInvocationId(),
    commandId: request.commandId,
    mode: 'draft',
    ...(finalValidation.route ? { route: finalValidation.route } : {}),
    input: { text: inputText },
    ...(finalValidation.target ? { target: finalValidation.target } : {}),
    ...(finalValidation.liveTargetRevision
      ? { liveTargetRevision: finalValidation.liveTargetRevision }
      : {}),
  };

  const result = await liveBridgeEntry.invoke(invocation, {
    timeoutMs: invocationTimeoutMs,
    signal,
  });

  // Post-await abort & overlay guard: never clobber a dismissed/replaced overlay (e.g. launchpad)
  if (signal?.aborted) {
    return {
      ok: false,
      code: 'REJECTED',
      message: '命令调用已取消',
    };
  }
  if (startedInSpotlight && core.getState().activeOverlay !== 'spotlight') {
    return {
      ok: false,
      code: 'REJECTED',
      message: 'Spotlight 已关闭或切换，已忽略过期回执',
    };
  }

  // Post-await bridge identity guard: block delivery side effects if iframe reloaded mid-flight
  if (!registry.getEntry(win.id, inst.id, lockedBridgeToken)) {
    return {
      ok: false,
      code: 'INSTANCE_CLOSED',
      message: `应用「${finalValidation.app.manifest.name}」页面已重新加载或连接已重置，已忽略过期回执`,
    };
  }

  // Post-await TOCTOU guard: verify session, grant, permission, and instance remain valid
  const postCheck = validateSpotlightCommandExecution(core.getState(), {
    ...request,
    ...resolveSessionAuth(),
  });
  if (!postCheck.ok) {
    return {
      ok: false,
      code: postCheck.code,
      message: postCheck.message,
    };
  }

  if (result.status === 'rejected') {
    return {
      ok: false,
      code: result.code ?? 'REJECTED',
      message: result.message ?? '应用校验未通过，已阻止执行',
    };
  }

  if (result.invocationId !== invocation.invocationId) {
    return {
      ok: false,
      code: 'REJECTED',
      message: '应用回执标识不匹配，已阻止跳转',
    };
  }

  // Draft commands MUST receive an explicit `draft_ready` receipt (never plain `accepted`)
  if (result.status !== 'draft_ready') {
    return {
      ok: false,
      code: 'REJECTED',
      message: '草稿命令必须返回 draft_ready 确认回执，已阻止跳转',
    };
  }

  // Verify echoed target identity consistency strictly:
  // - Target-bound draft receipts MUST echo BOTH `targetId` AND `targetType` matching the locked target.
  // - Targetless draft receipts MUST NOT include either `targetId` or `targetType`.
  // Host verifies only target identity consistency and never parses business routes.
  if (finalValidation.target) {
    if (
      !result.targetId ||
      !result.targetType ||
      result.targetId !== finalValidation.target.id ||
      result.targetType !== finalValidation.target.type
    ) {
      return {
        ok: false,
        code: 'TARGET_CHANGED',
        message: `应用返回的目标身份（targetId/targetType）缺失或与锁定目标「${finalValidation.target.label}」不一致，已阻止跳转`,
      };
    }
  } else if (result.targetId !== undefined || result.targetType !== undefined) {
    return {
      ok: false,
      code: 'TARGET_CHANGED',
      message: '应用返回了未锁定的目标身份字段，已阻止跳转',
    };
  }

  const currentWin = core.getState().windows[win.id];
  const targetRoute =
    result.route && SafeRelativeRouteSchema.safeParse(result.route).success
      ? result.route
      : finalValidation.route;

  if (currentWin) {
    if (currentWin.mode === 'minimized') {
      core.restoreWindow(currentWin.id);
    } else {
      core.focusWindow(currentWin.id);
    }
    if (targetRoute) {
      core.setWindowRoute(currentWin.id, targetRoute);
    }
  }
  if (core.getState().activeOverlay === 'spotlight') {
    core.setOverlay('none');
  }

  return {
    ok: true,
    status: 'draft_ready',
    route: targetRoute,
    message: result.message,
    targetLabel: result.targetLabel ?? finalValidation.target?.label,
  };
}
