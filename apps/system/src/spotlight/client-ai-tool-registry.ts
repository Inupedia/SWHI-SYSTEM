import type {
  AiClientToolResultPayload,
  AiExecuteClientToolEvent,
  AppId,
  WindowId,
  WorkspaceContextRef,
} from '@swhi/system-contracts';

export type ClientAiToolWindowInvoker = (
  invocation: AiExecuteClientToolEvent,
  timeoutMs?: number
) => Promise<AiClientToolResultPayload>;

interface ClientAiToolEntry {
  appId: AppId;
  windowId: WindowId;
  invoke: ClientAiToolWindowInvoker;
  isReady: () => boolean;
}

const executorsByWindow = new Map<WindowId, ClientAiToolEntry>();
const readinessListeners = new Set<() => void>();
let clientToolSeq = 0;

export function notifyClientAiToolBridgeStateChanged(): void {
  readinessListeners.forEach((fn) => fn());
}

export function registerClientAiToolExecutor(
  appId: AppId,
  windowId: WindowId,
  invoke: ClientAiToolWindowInvoker,
  isReady: () => boolean = () => true
): () => void {
  executorsByWindow.set(windowId, { appId, windowId, invoke, isReady });
  notifyClientAiToolBridgeStateChanged();
  return () => {
    unregisterClientAiToolExecutor(windowId);
  };
}

export function unregisterClientAiToolExecutor(windowId: WindowId): void {
  executorsByWindow.delete(windowId);
  notifyClientAiToolBridgeStateChanged();
}

function findReadyEntry(appId: AppId): ClientAiToolEntry | null {
  let target: ClientAiToolEntry | null = null;
  for (const entry of executorsByWindow.values()) {
    if (entry.appId === appId && entry.isReady()) {
      target = entry;
    }
  }
  return target;
}

function waitForReadyClientToolEntry(
  appId: AppId,
  timeoutMs: number
): Promise<ClientAiToolEntry | null> {
  const immediate = findReadyEntry(appId);
  if (immediate || timeoutMs <= 0) return Promise.resolve(immediate);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (entry: ClientAiToolEntry | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      readinessListeners.delete(onCheck);
      resolve(entry);
    };
    const onCheck = () => {
      const found = findReadyEntry(appId);
      if (found) finish(found);
    };
    readinessListeners.add(onCheck);
    const timer = setTimeout(() => finish(findReadyEntry(appId)), timeoutMs);
  });
}

export async function invokeRegisteredClientAiTool(params: {
  appId: AppId;
  toolId: string;
  args: Record<string, unknown>;
  activeContext?: WorkspaceContextRef | null;
  waitForReadyMs?: number;
}): Promise<AiClientToolResultPayload | null> {
  const { appId, toolId, args, activeContext, waitForReadyMs = 10_000 } = params;
  const target = await waitForReadyClientToolEntry(appId, waitForReadyMs);
  if (!target) return null;

  const makeEvent = (): AiExecuteClientToolEvent => ({
    invocationId: `ai-client-tool-${Date.now()}-${++clientToolSeq}`,
    toolId,
    args,
    ...(activeContext ? { activeContext } : {}),
  });

  let result = await target.invoke(makeEvent());
  for (const retryDelayMs of [100, 250]) {
    if (result.ok || !result.summary.includes('未在当前前端窗口注册工具')) {
      break;
    }
    await new Promise((r) => setTimeout(r, retryDelayMs));
    const retryTarget = findReadyEntry(appId);
    if (!retryTarget) break;
    result = await retryTarget.invoke(makeEvent());
  }
  return result;
}
