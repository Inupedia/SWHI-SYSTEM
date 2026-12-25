import {
  type AppId,
  type InstanceId,
  type SpotlightCommandMode,
  type SpotlightCommandSource,
  type SpotlightCommandTarget,
  type SpotlightParamValues,
  type SpotlightParamsSchema,
  type SpotlightTargetPolicy,
  type WindowId,
} from '@swhi/system-contracts';
import {
  evaluateDynamicSpotlightCommand,
  selectActiveAppSpotlightCommands,
  selectManifestSpotlightCommands,
  type SystemState,
} from '@swhi/system-core';
import {
  defaultSpotlightRegistry,
  type SpotlightCommandRegistry,
} from './command-dispatcher';

export interface SpotlightAppCommandEntry {
  id: string;
  source: Extract<SpotlightCommandSource, 'manifest' | 'instance'>;
  mode: SpotlightCommandMode;
  appId: AppId;
  appName: string;
  appIcon: string;
  accentColor?: string;
  commandId: string;
  section: string;
  badge: string;
  title: string;
  subtitle: string;
  description?: string;
  paramsSchema?: SpotlightParamsSchema;
  keywords: string[];
  route?: string;
  requiredPermission?: string;
  instanceId?: InstanceId;
  windowId?: WindowId;
  commandEpoch?: number;
  bridgeToken?: string;
  running: boolean;
  focused: boolean;
  target?: SpotlightCommandTarget;
  targetPolicy?: SpotlightTargetPolicy;
  inputSpec?: {
    placeholder: string;
    submitLabel: string;
    maxLength: number;
    required: boolean;
  };
}

/**
 * Builds the unified, permission-filtered Spotlight command entries from:
 * 1. Running App instances (dynamic commands via SDK)
 * 2. Authorized AppManifests (static commands available even before App launch)
 *
 * Dynamic entry display IDs include `windowId` so multi-instance (`singleton=false`) windows
 * registering the same `commandId` never collide in React keys. Static manifest deduplication
 * still keys by `(appId, commandId)` so live dynamic commands take precedence without duplicating.
 */
export function buildAppSpotlightCommandEntries(
  state: SystemState,
  registry: SpotlightCommandRegistry = defaultSpotlightRegistry
): {
  dynamicEntries: SpotlightAppCommandEntry[];
  staticEntries: SpotlightAppCommandEntry[];
  focusedAppName: string | null;
} {
  const activeBundles = selectActiveAppSpotlightCommands(state);
  const manifestBundles = selectManifestSpotlightCommands(state);

  const focusedAppName = activeBundles.find((b) => b.focused)?.appName ?? null;
  const dynamicKeys = new Set<string>();
  const dynamicEntries: SpotlightAppCommandEntry[] = [];

  for (const bundle of activeBundles) {
    const sectionTitle = bundle.focused
      ? `当前应用 · ${bundle.appName}`
      : `已打开应用 · ${bundle.appName}`;
    const bridgeToken = registry.getBridgeToken(bundle.windowId, bundle.instanceId);
    for (const cmd of bundle.commands) {
      const mode: SpotlightCommandMode = cmd.mode ?? 'navigate';
      dynamicKeys.add(`${bundle.appId}:${cmd.id}`);
      const badge =
        mode === 'draft' && cmd.target
          ? `${cmd.group || '草稿'} · ${cmd.target.label}`
          : cmd.group || (mode === 'draft' ? '草稿输入' : bundle.appName);
      const subtitle =
        cmd.subtitle ||
        (cmd.target
          ? `${bundle.appName} · 目标：${cmd.target.label}`
          : `${bundle.appName}${cmd.group ? ` · ${cmd.group}` : ''}`);
      dynamicEntries.push({
        id: `app-cmd:${bundle.appId}:${bundle.windowId}:${cmd.id}`,
        source: 'instance',
        mode,
        appId: bundle.appId,
        appName: bundle.appName,
        appIcon: bundle.appIcon,
        accentColor: bundle.accentColor,
        commandId: cmd.id,
        section: sectionTitle,
        badge,
        title: cmd.title,
        subtitle,
        description: cmd.description,
        paramsSchema: cmd.paramsSchema,
        keywords: [
          cmd.title,
          cmd.subtitle ?? '',
          cmd.description ?? '',
          cmd.group ?? '',
          bundle.appName,
          cmd.route ?? '',
          cmd.target?.label ?? '',
          cmd.target?.subtitle ?? '',
          ...cmd.keywords,
        ].filter(Boolean),
        route: cmd.route,
        requiredPermission: cmd.requiredPermission,
        instanceId: bundle.instanceId,
        windowId: bundle.windowId,
        commandEpoch: bundle.commandEpoch,
        bridgeToken,
        running: true,
        focused: bundle.focused,
        target: cmd.target,
        targetPolicy: cmd.targetPolicy,
        inputSpec:
          mode === 'draft'
            ? {
                placeholder:
                  cmd.input?.placeholder ??
                  (cmd.target
                    ? `输入要提交到「${cmd.target.label}」的内容…`
                    : `输入「${cmd.title}」内容…`),
                submitLabel: cmd.input?.submitLabel ?? '生成草稿并确认',
                maxLength: cmd.input?.maxLength ?? 500,
                required: cmd.input?.required ?? true,
              }
            : undefined,
      });
    }
  }

  const staticEntries: SpotlightAppCommandEntry[] = [];
  for (const bundle of manifestBundles) {
    for (const cmd of bundle.commands) {
      if (dynamicKeys.has(`${bundle.appId}:${cmd.id}`)) continue;
      const mode: SpotlightCommandMode = cmd.mode ?? 'navigate';
      staticEntries.push({
        id: `manifest-cmd:${bundle.appId}:${cmd.id}`,
        source: 'manifest',
        mode,
        appId: bundle.appId,
        appName: bundle.appName,
        appIcon: bundle.appIcon,
        accentColor: bundle.accentColor,
        commandId: cmd.id,
        section: '应用快捷入口',
        badge: cmd.group || (mode === 'draft' ? '草稿唤醒' : bundle.appName),
        title: cmd.title,
        subtitle:
          cmd.subtitle ||
          `${bundle.appName}${bundle.running ? '' : ' · 未启动，选择后自动唤醒'}`,
        description: cmd.description,
        paramsSchema: cmd.paramsSchema,
        keywords: [
          cmd.title,
          cmd.subtitle ?? '',
          cmd.description ?? '',
          cmd.group ?? '',
          bundle.appName,
          cmd.route,
          ...cmd.keywords,
        ].filter(Boolean),
        route: cmd.route,
        requiredPermission: cmd.requiredPermission,
        running: bundle.running,
        focused: false,
        inputSpec:
          mode === 'draft'
            ? {
                placeholder: cmd.input?.placeholder ?? `输入「${cmd.title}」内容…`,
                submitLabel:
                  cmd.input?.submitLabel ??
                  (bundle.running ? '生成草稿并确认' : '唤醒应用并填入草稿'),
                maxLength: cmd.input?.maxLength ?? 500,
                required: cmd.input?.required ?? true,
              }
            : undefined,
      });
    }
  }

  return { dynamicEntries, staticEntries, focusedAppName };
}

export interface SpotlightInputSession {
  sessionId: string;
  source: 'manifest' | 'instance';
  appId: AppId;
  appName: string;
  appIcon: string;
  accentColor?: string;
  instanceId: InstanceId;
  windowId: WindowId;
  commandId: string;
  mode: SpotlightCommandMode;
  commandEpoch?: number;
  bridgeToken?: string;
  title: string;
  subtitle: string;
  lockedRoute?: string;
  lockedRequiredPermission?: string;
  lockedTarget?: SpotlightCommandTarget;
  lockedParams?: SpotlightParamValues;
  targetPolicy: SpotlightTargetPolicy;
  inputSpec: {
    placeholder: string;
    submitLabel: string;
    maxLength: number;
    required: boolean;
  };
}

let inputSessionSeq = 0;

/**
 * Captures an immutable snapshot of a dynamic or static draft command (including its locked target,
 * commandEpoch, and non-reusable bridgeToken) when the user enters Spotlight command input mode.
 */
export function createSpotlightInputSession(
  entry: SpotlightAppCommandEntry,
  lockedParams?: SpotlightParamValues
): SpotlightInputSession | null {
  if (entry.mode !== 'draft') {
    return null;
  }
  if (entry.source === 'instance' && (!entry.windowId || !entry.instanceId)) {
    return null;
  }
  inputSessionSeq += 1;
  return {
    sessionId: `spot-session-${inputSessionSeq}`,
    source: entry.source,
    appId: entry.appId,
    appName: entry.appName,
    appIcon: entry.appIcon,
    accentColor: entry.accentColor,
    instanceId: entry.instanceId ?? '',
    windowId: entry.windowId ?? '',
    commandId: entry.commandId,
    mode: entry.mode,
    commandEpoch: entry.commandEpoch,
    bridgeToken: entry.bridgeToken,
    title: entry.title,
    subtitle: entry.subtitle,
    lockedRoute: entry.route,
    lockedRequiredPermission: entry.requiredPermission,
    lockedTarget: entry.target ? { ...entry.target } : undefined,
    lockedParams: lockedParams ? { ...lockedParams } : undefined,
    targetPolicy: entry.targetPolicy ?? 'lock-and-revalidate',
    inputSpec: entry.inputSpec ?? {
      placeholder: `输入「${entry.title}」内容…`,
      submitLabel: entry.source === 'manifest' && !entry.running ? '唤醒应用并填入草稿' : '生成草稿并确认',
      maxLength: 500,
      required: !lockedParams || Object.keys(lockedParams).length === 0,
    },
  };
}

export type InputSessionLiveStatus =
  | { kind: 'ok'; severity: 'none'; message: null; liveTarget?: SpotlightCommandTarget }
  | {
      kind: 'target_switched';
      severity: 'warning' | 'danger';
      message: string;
      liveTarget: SpotlightCommandTarget;
    }
  | {
      kind: 'target_cleared' | 'command_revoked' | 'permission_revoked' | 'instance_closed';
      severity: 'danger';
      message: string;
    };

/**
 * Evaluates live context/target/permission/instance/bridge changes against a locked input session.
 * Delegates compatibility rules directly to `@swhi/system-core`'s `evaluateDynamicSpotlightCommand`
 * so UI status and Core execution validation share one authoritative implementation.
 * NEVER mutates `session.lockedTarget`.
 */
export function evaluateInputSessionStatus(
  state: SystemState,
  session: SpotlightInputSession,
  registry: SpotlightCommandRegistry = defaultSpotlightRegistry
): InputSessionLiveStatus {
  if (session.source === 'manifest') {
    const appEntry = state.catalog[session.appId];
    if (!appEntry || !appEntry.enabled) {
      return {
        kind: 'permission_revoked',
        severity: 'danger',
        message: `应用「${session.appName}」已停用或未授权，提交将被阻止。`,
      };
    }
    const decl = (appEntry.manifest.spotlightCommands ?? []).find(
      (c) => c.id === session.commandId && (c.mode ?? 'navigate') === 'draft'
    );
    if (!decl) {
      return {
        kind: 'command_revoked',
        severity: 'danger',
        message: '该静态草稿命令已从应用清单中移除，提交将被阻止。',
      };
    }
    return { kind: 'ok', severity: 'none', message: null };
  }

  if (!session.windowId || !session.instanceId) {
    return {
      kind: 'instance_closed',
      severity: 'danger',
      message: `应用「${session.appName}」实例无效，原输入会话已失效。`,
    };
  }

  if (session.bridgeToken !== undefined) {
    const liveToken = registry.getBridgeToken(session.windowId, session.instanceId);
    if (liveToken !== session.bridgeToken) {
      return {
        kind: 'instance_closed',
        severity: 'danger',
        message: `应用「${session.appName}」页面已重新加载或连接已重置，原输入会话已失效，提交将被阻止。`,
      };
    }
    const connState = registry.getConnectionState(session.windowId, session.instanceId);
    if (connState === 'DISCONNECTED' || connState === 'DISPOSED') {
      return {
        kind: 'instance_closed',
        severity: 'danger',
        message: `应用「${session.appName}」连接已断开，原输入会话已失效，提交将被阻止。`,
      };
    }
  }

  const evalResult = evaluateDynamicSpotlightCommand(state, {
    appId: session.appId,
    appName: session.appName,
    instanceId: session.instanceId,
    windowId: session.windowId,
    commandId: session.commandId,
    mode: session.mode,
    lockedRoute: session.lockedRoute,
    lockedRequiredPermission: session.lockedRequiredPermission,
    lockedTarget: session.lockedTarget,
    targetPolicy: session.targetPolicy,
    commandEpoch: session.commandEpoch,
  });

  if (!evalResult.ok) {
    if (evalResult.kind === 'target_switched' && evalResult.liveTarget) {
      return {
        kind: 'target_switched',
        severity: 'danger',
        liveTarget: evalResult.liveTarget,
        message: evalResult.message,
      };
    }
    return {
      kind: evalResult.kind === 'target_switched' ? 'target_cleared' : evalResult.kind,
      severity: 'danger',
      message: evalResult.message,
    };
  }

  if (evalResult.targetSwitched && evalResult.liveTarget && evalResult.warningMessage) {
    return {
      kind: 'target_switched',
      severity: 'warning',
      liveTarget: evalResult.liveTarget,
      message: evalResult.warningMessage,
    };
  }

  return {
    kind: 'ok',
    severity: 'none',
    message: null,
    liveTarget: evalResult.liveTarget,
  };
}
