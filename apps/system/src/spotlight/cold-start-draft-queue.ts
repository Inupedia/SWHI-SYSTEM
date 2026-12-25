import {
  SafeRelativeRouteSchema,
  type SpotlightExecuteCommandEvent,
} from '@swhi/system-contracts';
import {
  validateSpotlightCommandExecution,
  type ManifestSpotlightExecutionRequest,
  type SpotlightSessionStatus,
  type SystemCore,
} from '@swhi/system-core';
import type {
  RegisteredExecutorEntry,
  SpotlightCommandExecutionOutcome,
  SpotlightCommandRegistry,
} from './command-dispatcher';

export interface ExecuteManifestSpotlightOptions {
  core: SystemCore;
  request: ManifestSpotlightExecutionRequest;
  registry: SpotlightCommandRegistry;
  startedInSpotlight: boolean;
  invocationTimeoutMs: number;
  createInvocationId: () => string;
  resolveSessionAuth: () => {
    sessionLocked: boolean;
    sessionStatus?: SpotlightSessionStatus;
  };
  signal?: AbortSignal;
}

function findActiveAppWindow(core: SystemCore, appId: string) {
  const state = core.getState();
  const win = Object.values(state.windows).find(
    (w) => w.appId === appId && w.runtimeState !== 'unloaded'
  );
  const inst = win ? state.instances[win.instanceId] : undefined;
  return { win, inst };
}

async function waitForReadyAppBridge(params: {
  core: SystemCore;
  registry: SpotlightCommandRegistry;
  appId: string;
  timeoutMs: number;
  signal?: AbortSignal;
}): Promise<{
  winId: string;
  instId: string;
  entry: RegisteredExecutorEntry;
} | null> {
  const { core, registry, appId, timeoutMs, signal } = params;

  const checkReady = () => {
    const { win, inst } = findActiveAppWindow(core, appId);
    if (!win || !inst) return null;
    if (inst.status === 'failed' || win.status === 'failed') return null;
    const entry = registry.getEntry(win.id, inst.id);
    if (!entry || entry.getConnectionState() !== 'READY') return null;
    return { winId: win.id, instId: inst.id, entry };
  };

  const immediate = checkReady();
  if (immediate) return immediate;
  if (signal?.aborted) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: ReturnType<typeof checkReady>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubRegistry();
      unsubStarted();
      unsubFailed();
      cleanupAbort?.();
      resolve(value);
    };

    const onCheck = () => {
      const { win, inst } = findActiveAppWindow(core, appId);
      if (inst?.status === 'failed' || win?.status === 'failed') {
        finish(null);
        return;
      }
      const found = checkReady();
      if (found) finish(found);
    };

    const unsubRegistry = registry.subscribe(onCheck);
    const unsubStarted = core.events.on('app.started', (ev) => {
      if (ev.appId === appId) onCheck();
    });
    const unsubFailed = core.events.on('app.failed', (ev) => {
      if (ev.appId === appId) finish(null);
    });

    let cleanupAbort: (() => void) | undefined;
    if (signal) {
      const onAbort = () => finish(null);
      signal.addEventListener('abort', onAbort, { once: true });
      cleanupAbort = () => signal.removeEventListener('abort', onAbort);
    }

    const timer = setTimeout(() => finish(checkReady()), timeoutMs);
  });
}

function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false);
  return new Promise((resolve) => {
    const onAbort = () => {
      clearTimeout(t);
      resolve(false);
    };
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve(true);
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Executes static `AppManifest.spotlightCommands`:
 * - `mode: 'navigate'`: preserves singleton PROBING / UNVERIFIED / dirty-reload protection
 *   and launches or routes the app.
 * - `mode: 'draft'` (Cold-Start Draft Queue): wakes up a closed/unloaded app if needed,
 *   waits for authenticated `HostRpcBridge` `READY` + SDK `onExecuteCommand` registration,
 *   and delivers `spotlight.executeCommand` with structured `params` and `input`, requiring
 *   an explicit `draft_ready` receipt before focusing the app.
 */
export async function executeManifestSpotlightCommand(
  opts: ExecuteManifestSpotlightOptions
): Promise<SpotlightCommandExecutionOutcome> {
  const {
    core,
    request,
    registry,
    startedInSpotlight,
    invocationTimeoutMs,
    createInvocationId,
    resolveSessionAuth,
    signal,
  } = opts;

  const preCheck = validateSpotlightCommandExecution(core.getState(), {
    ...request,
    ...resolveSessionAuth(),
  });
  if (!preCheck.ok || preCheck.source !== 'manifest') {
    return {
      ok: false,
      code: preCheck.ok ? 'COMMAND_REVOKED' : preCheck.code,
      message: preCheck.ok ? '该静态命令已不可用，已阻止执行' : preCheck.message,
    };
  }

  if (preCheck.app.manifest.window.singleton) {
    const { win: preWin, inst: preInst } = findActiveAppWindow(core, preCheck.app.manifest.id);
    if (preInst?.status === 'stopping') {
      return {
        ok: false,
        code: 'INSTANCE_UNAVAILABLE',
        message: `应用「${preCheck.app.manifest.name}」正在关闭，请稍后再试`,
      };
    }
    if (preWin && preInst) {
      const preEntry = registry.getEntry(preWin.id, preInst.id);
      if (preEntry && preEntry.getConnectionState() === 'PROBING') {
        await preEntry.waitForProbeSettlement({ signal });
      }
    }
  }

  if (signal?.aborted) {
    return { ok: false, code: 'REJECTED', message: '命令调用已取消' };
  }
  if (startedInSpotlight && core.getState().activeOverlay !== 'spotlight') {
    return { ok: false, code: 'REJECTED', message: 'Spotlight 已关闭或切换，已取消本次执行' };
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

  const appId = finalStaticValidation.app.manifest.id;
  const appName = finalStaticValidation.app.manifest.name;

  if (finalStaticValidation.app.manifest.window.singleton) {
    const { win: existingWin, inst: existingInst } = findActiveAppWindow(core, appId);

    if (existingInst?.status === 'stopping') {
      return {
        ok: false,
        code: 'INSTANCE_UNAVAILABLE',
        message: `应用「${appName}」正在关闭，请稍后再试`,
      };
    }

    if (existingInst && existingWin) {
      const isFailed = existingInst.status === 'failed' || existingWin.status === 'failed';
      const bridgeEntry = registry.getEntry(existingWin.id, existingInst.id);
      const connState = bridgeEntry?.getConnectionState() ?? null;

      if (isFailed || connState === 'DISCONNECTED' || connState === 'DISPOSED') {
        if (existingWin.dirty && !request.allowDirtyReload) {
          return {
            ok: false,
            code: 'DIRTY_CONFIRMATION_REQUIRED',
            message: `应用「${appName}」包含未保存内容，重新加载将丢失未保存更改；请确认后再重新加载。`,
            recovery: {
              kind: 'dirty_reload',
              source: 'manifest',
              appId,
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
              message: `应用「${appName}」包含未保存内容，请确认后再重新加载。`,
              recovery: {
                kind: 'dirty_reload',
                source: 'manifest',
                appId,
                commandId: request.commandId,
                instanceId: existingInst.id,
                windowId: existingWin.id,
                route: finalStaticValidation.route,
                dirty: true,
              },
            };
          }
          return { ok: false, code: 'INSTANCE_UNAVAILABLE', message: retried.message };
        }
        if (finalStaticValidation.mode === 'navigate') {
          return {
            ok: true,
            status: 'retrying',
            route: finalStaticValidation.route,
            message: `应用「${appName}」正在重试恢复并打开目标页面`,
          };
        }
      } else if (connState === 'PROBING' || connState === 'UNRESPONSIVE') {
        return {
          ok: false,
          code: 'INSTANCE_UNAVAILABLE',
          message: `应用「${appName}」连接正在核验或响应缓慢，已保留当前页面内容，请稍后再试`,
        };
      } else if (connState === 'UNVERIFIED') {
        if (finalStaticValidation.mode === 'draft') {
          return {
            ok: false,
            code: 'INSTANCE_UNAVAILABLE',
            message: `应用「${appName}」使用旧版 SDK 且连接待核实，无法执行草稿命令`,
          };
        }
        if (request.unverifiedLegacyAction === 'reload') {
          if (existingWin.dirty && !request.allowDirtyReload) {
            return {
              ok: false,
              code: 'DIRTY_CONFIRMATION_REQUIRED',
              message: `应用「${appName}」包含未保存内容，重新加载将丢失未保存更改；请确认后再重新加载。`,
              recovery: {
                kind: 'dirty_reload',
                source: 'manifest',
                appId,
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
              code:
                retried.code === 'WINDOW_DIRTY'
                  ? 'DIRTY_CONFIRMATION_REQUIRED'
                  : 'INSTANCE_UNAVAILABLE',
              message: retried.message,
            };
          }
          return {
            ok: true,
            status: 'retrying',
            route: finalStaticValidation.route,
            message: `应用「${appName}」正在重新加载并打开目标页面`,
          };
        }
        if (request.unverifiedLegacyAction === 'continue') {
          const launched = core.launchApp(appId, { route: finalStaticValidation.route });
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
          return { ok: true, status: 'accepted', route: finalStaticValidation.route };
        }
        return {
          ok: false,
          code: 'INSTANCE_UNAVAILABLE',
          message: `应用「${appName}」使用旧版 SDK 且页面刚发生加载，无法自动探测连接是否存活；可选择重新加载恢复或继续尝试直接跳转（升级新版 SDK 可自动检测）。`,
          recovery: {
            kind: 'unverified_legacy',
            source: 'manifest',
            appId,
            commandId: request.commandId,
            instanceId: existingInst.id,
            windowId: existingWin.id,
            route: finalStaticValidation.route,
            dirty: existingWin.dirty,
          },
        };
      }
    }
  }

  // Launch or focus the app window
  const launched = core.launchApp(appId, { route: finalStaticValidation.route });
  if (!launched.ok) {
    return {
      ok: false,
      code: launched.code === 'APP_DISABLED' ? 'APP_DISABLED' : 'APP_UNAUTHORIZED',
      message: launched.message,
    };
  }

  if (finalStaticValidation.mode === 'navigate') {
    if (startedInSpotlight && core.getState().activeOverlay === 'spotlight') {
      core.setOverlay('none');
    }
    return {
      ok: true,
      status: 'accepted',
      route: finalStaticValidation.route,
    };
  }

  // Cold-Start Draft Queue: wait for HostRpcBridge READY and deliver draft invocation
  const readyTimeoutMs = Math.max(invocationTimeoutMs, 12_000);
  const readyTarget = await waitForReadyAppBridge({
    core,
    registry,
    appId,
    timeoutMs: readyTimeoutMs,
    signal,
  });

  if (signal?.aborted) {
    return { ok: false, code: 'REJECTED', message: '命令调用已取消' };
  }
  if (!readyTarget) {
    return {
      ok: false,
      code: 'TIMEOUT',
      message: `应用「${appName}」在冷启动时间内尚未完成 SDK 连接就绪，请稍后重试`,
    };
  }

  const lockedToken = readyTarget.entry.bridgeToken;
  const inputText = (request.inputText ?? '').trim();
  const retryDelays = [0, 80, 200, 450, 900, 1600, 2600];
  let lastResult = null;
  let lastInvocationId = '';

  for (const delayMs of retryDelays) {
    if (delayMs > 0) {
      const ok = await sleepWithAbort(delayMs, signal);
      if (!ok) return { ok: false, code: 'REJECTED', message: '命令调用已取消' };
    }
    const liveEntry = registry.getEntry(readyTarget.winId, readyTarget.instId, lockedToken);
    if (!liveEntry || liveEntry.getConnectionState() !== 'READY') {
      return {
        ok: false,
        code: 'INSTANCE_CLOSED',
        message: `应用「${appName}」连接在启动过程中已变更，请重试`,
      };
    }
    const invocation: SpotlightExecuteCommandEvent = {
      invocationId: createInvocationId(),
      commandId: request.commandId,
      mode: 'draft',
      ...(finalStaticValidation.route ? { route: finalStaticValidation.route } : {}),
      input: { text: inputText },
      ...(finalStaticValidation.params ? { params: finalStaticValidation.params } : {}),
    };
    lastInvocationId = invocation.invocationId;
    lastResult = await liveEntry.invoke(invocation, { timeoutMs: invocationTimeoutMs, signal });
    if (lastResult.status !== 'rejected' || lastResult.code !== 'HANDLER_NOT_REGISTERED') {
      break;
    }
  }

  if (signal?.aborted) {
    return { ok: false, code: 'REJECTED', message: '命令调用已取消' };
  }
  if (startedInSpotlight && core.getState().activeOverlay !== 'spotlight') {
    return { ok: false, code: 'REJECTED', message: 'Spotlight 已关闭或切换，已忽略过期回执' };
  }

  const postCheck = validateSpotlightCommandExecution(core.getState(), {
    ...request,
    ...resolveSessionAuth(),
  });
  if (!postCheck.ok) {
    return { ok: false, code: postCheck.code, message: postCheck.message };
  }

  if (!lastResult || lastResult.status === 'rejected') {
    return {
      ok: false,
      code: lastResult?.code ?? 'REJECTED',
      message: lastResult?.message ?? '应用校验未通过，已阻止执行',
    };
  }
  if (lastResult.invocationId !== lastInvocationId || lastResult.status !== 'draft_ready') {
    return {
      ok: false,
      code: 'REJECTED',
      message: '草稿命令必须返回有效的 draft_ready 确认回执，已阻止跳转',
    };
  }

  const currentWin = core.getState().windows[readyTarget.winId];
  const targetRoute =
    lastResult.route && SafeRelativeRouteSchema.safeParse(lastResult.route).success
      ? lastResult.route
      : finalStaticValidation.route;
  if (currentWin) {
    if (currentWin.mode === 'minimized') core.restoreWindow(currentWin.id);
    else core.focusWindow(currentWin.id);
    if (targetRoute) core.setWindowRoute(currentWin.id, targetRoute);
  }
  if (core.getState().activeOverlay === 'spotlight') {
    core.setOverlay('none');
  }

  return {
    ok: true,
    status: 'draft_ready',
    route: targetRoute,
    message: lastResult.message,
    targetLabel: lastResult.targetLabel,
  };
}
