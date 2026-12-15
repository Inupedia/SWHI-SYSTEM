import {
  hasPermission,
  SafeRelativeRouteSchema,
  type AppId,
  type AppInstance,
  type AppSpotlightCommandDeclaration,
  type GrantedApp,
  type InstanceId,
  type SpotlightCommandMode,
  type SpotlightCommandTarget,
  type SpotlightExecutionErrorCode,
  type SpotlightRegisteredCommandItem,
  type SpotlightTargetPolicy,
  type WindowId,
  type WindowInstance,
} from '@swhi/system-contracts';
import type { SystemState } from '../store/system-store.js';
import { selectGrantedApps, selectRunningAppIds } from '../store/selectors.js';

export interface ManifestAppSpotlightCommands {
  appId: AppId;
  appName: string;
  appIcon: string;
  accentColor?: string;
  running: boolean;
  commands: AppSpotlightCommandDeclaration[];
}

function isTrustModeSpotlightEligible(entry: GrantedApp): boolean {
  const mode = entry.manifest.trustMode ?? 'trusted_internal';
  return mode === 'trusted_internal';
}

/**
 * Discovers static Spotlight commands declared in authorized AppManifests.
 * Discoverable even when the owning App has not been launched yet, while enforcing
 * catalog authorization, trustMode, capability, and fine-grained permission constraints.
 */
export function selectManifestSpotlightCommands(
  state: SystemState
): ManifestAppSpotlightCommands[] {
  const runningAppIds = selectRunningAppIds(state);
  const result: ManifestAppSpotlightCommands[] = [];

  for (const entry of selectGrantedApps(state)) {
    if (!isTrustModeSpotlightEligible(entry)) continue;
    const declared = entry.manifest.spotlightCommands;
    if (!declared || declared.length === 0) continue;

    const authorizedCommands = declared.filter((cmd) => {
      if (cmd.requiredCapability && !entry.grantedCapabilities.includes(cmd.requiredCapability)) {
        return false;
      }
      if (
        cmd.requiredPermission &&
        !hasPermission(entry.grantedPermissions ?? [], cmd.requiredPermission)
      ) {
        return false;
      }
      return SafeRelativeRouteSchema.safeParse(cmd.route).success;
    });

    if (authorizedCommands.length === 0) continue;

    result.push({
      appId: entry.manifest.id,
      appName: entry.manifest.name,
      appIcon: entry.manifest.icon,
      accentColor: entry.manifest.accentColor,
      running: runningAppIds.has(entry.manifest.id),
      commands: authorizedCommands,
    });
  }

  return result;
}

export type SpotlightSessionStatus = 'authenticated' | 'locked' | 'unauthenticated';

export interface ManifestSpotlightExecutionRequest {
  source: 'manifest';
  appId: AppId;
  commandId: string;
  sessionLocked?: boolean;
  sessionStatus?: SpotlightSessionStatus;
  /** Explicit user confirmation allowing reload of a dirty window when recovery is required. */
  allowDirtyReload?: boolean;
  /** Explicit user decision when a legacy SDK bridge is in UNVERIFIED state after unknown load. */
  unverifiedLegacyAction?: 'reload' | 'continue';
}

export interface DynamicSpotlightCommandCheck {
  appId: AppId;
  appName?: string;
  instanceId: InstanceId;
  windowId: WindowId;
  commandId: string;
  mode?: SpotlightCommandMode;
  lockedRoute?: string;
  lockedRequiredPermission?: string;
  lockedTarget?: SpotlightCommandTarget;
  targetPolicy?: SpotlightTargetPolicy;
  /** Monotonic per-window command epoch captured when the session/entry was created. */
  commandEpoch?: number;
  sessionLocked?: boolean;
  sessionStatus?: SpotlightSessionStatus;
}

export interface InstanceSpotlightExecutionRequest extends DynamicSpotlightCommandCheck {
  source: 'instance';
  /** Non-reusable bridge connection token verified by the Host command dispatcher. */
  bridgeToken?: string;
  inputText?: string;
  /** Explicit user confirmation allowing reload of a dirty window when recovery is required. */
  allowDirtyReload?: boolean;
  /** Explicit user decision when a legacy SDK bridge is in UNVERIFIED state after unknown load. */
  unverifiedLegacyAction?: 'reload' | 'continue';
}

export type SpotlightExecutionRequest =
  | ManifestSpotlightExecutionRequest
  | InstanceSpotlightExecutionRequest;

export type DynamicSpotlightStatusKind =
  | 'target_switched'
  | 'target_cleared'
  | 'command_revoked'
  | 'permission_revoked'
  | 'instance_closed';

export type DynamicSpotlightCommandEvaluation =
  | {
      ok: true;
      mode: SpotlightCommandMode;
      app: GrantedApp;
      window: WindowInstance;
      instance: AppInstance;
      liveCmd: SpotlightRegisteredCommandItem;
      /**
       * Effective route for this invocation.
       * When the live target switched away from `lockedTarget`, Host NEVER borrows
       * `liveCmd.route`; only `lockedRoute` (or undefined) is preserved here, allowing
       * the App to return an explicit confirmation route after re-validating `lockedTarget`.
       */
      route?: string;
      /** Immutable locked target preserved verbatim (including locked `revision`). */
      target?: SpotlightCommandTarget;
      /** Live target currently registered by the App (may differ from `target` under lock-and-revalidate). */
      liveTarget?: SpotlightCommandTarget;
      /**
       * Latest revision observed on the live target when its `(type, id)` still matches `target`.
       * Host forwards locked `target.revision` verbatim and optionally exposes `liveTargetRevision`;
       * the App owns authoritative business validation of revision staleness.
       */
      liveTargetRevision?: string;
      targetSwitched: boolean;
      warningMessage: string | null;
    }
  | {
      ok: false;
      kind: DynamicSpotlightStatusKind;
      code: SpotlightExecutionErrorCode;
      message: string;
      liveTarget?: SpotlightCommandTarget;
    };

export type SpotlightCommandExecutionValidation =
  | {
      ok: true;
      source: 'manifest' | 'instance';
      mode: SpotlightCommandMode;
      app: GrantedApp;
      window?: WindowInstance;
      instance?: AppInstance;
      route?: string;
      target?: SpotlightCommandTarget;
      liveTargetRevision?: string;
      targetSwitched?: boolean;
    }
  | {
      ok: false;
      code: SpotlightExecutionErrorCode;
      message: string;
    };

function checkSessionAuth(req: {
  sessionLocked?: boolean;
  sessionStatus?: SpotlightSessionStatus;
}): { code: SpotlightExecutionErrorCode; message: string } | null {
  if (req.sessionLocked || req.sessionStatus === 'locked') {
    return {
      code: 'SESSION_LOCKED',
      message: '会话已锁定，无法执行 Spotlight 命令',
    };
  }
  if (req.sessionStatus === 'unauthenticated') {
    return {
      code: 'UNAUTHORIZED',
      message: '会话未登录或已失效，无法执行 Spotlight 命令',
    };
  }
  return null;
}

/**
 * Single authoritative compatibility and security evaluator for dynamic (`instance`) Spotlight
 * commands, shared by both Spotlight UI live status (`evaluateInputSessionStatus`) and Core
 * execution validation (`validateSpotlightCommandExecution`).
 *
 * Enforces:
 * - Session auth/lock, catalog grant/enabled, `trusted_internal` trustMode
 * - Window/instance liveness and monotonic `commandEpoch` (invalidated on reload/clear/retry)
 * - `navigation:receive` capability for BOTH `navigate` and `draft` modes
 * - Both locked and live `requiredPermission` checks
 * - Strict mode compatibility (mode drift `draft <-> navigate` is rejected; `req.mode` never overrides `liveCmd.mode`)
 * - Strict target compatibility: target presence drift (`none <-> target`) and `target.type` drift are rejected
 * - Strictest `targetPolicy`: if EITHER initial snapshot OR live command demands `active-only`, target switch is rejected
 * - No route borrowing across switched targets (`liveCmd.route` is never borrowed when target switched)
 * - Verbatim preservation of `lockedTarget` (including `revision`), delegating revision freshness rules to the App
 */
export function evaluateDynamicSpotlightCommand(
  state: SystemState,
  req: DynamicSpotlightCommandCheck
): DynamicSpotlightCommandEvaluation {
  const sessionErr = checkSessionAuth(req);
  if (sessionErr) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: sessionErr.code,
      message: sessionErr.message,
    };
  }

  const entry = state.catalog[req.appId];
  const displayName = entry?.manifest.name ?? req.appName ?? req.appId;
  if (!entry) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: 'APP_UNAUTHORIZED',
      message: `应用「${displayName}」未在授权目录中，提交将被阻止。`,
    };
  }
  if (!entry.enabled) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: 'APP_DISABLED',
      message: `应用「${entry.manifest.name}」已被停用，提交将被阻止。`,
    };
  }
  if (!isTrustModeSpotlightEligible(entry)) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: 'CAPABILITY_DENIED',
      message: `应用「${entry.manifest.name}」的安全策略不允许 Spotlight 命令执行。`,
    };
  }

  const win = state.windows[req.windowId];
  if (!win || win.appId !== req.appId || win.instanceId !== req.instanceId) {
    return {
      ok: false,
      kind: 'instance_closed',
      code: 'INSTANCE_CLOSED',
      message: `应用「${entry.manifest.name}」原实例已关闭，动态命令已失效。`,
    };
  }
  if (win.runtimeState === 'unloaded') {
    return {
      ok: false,
      kind: 'instance_closed',
      code: 'INSTANCE_UNAVAILABLE',
      message: `应用「${entry.manifest.name}」窗口已挂起卸载，请重新打开后再操作。`,
    };
  }
  const inst = state.instances[req.instanceId];
  if (!inst) {
    return {
      ok: false,
      kind: 'instance_closed',
      code: 'INSTANCE_CLOSED',
      message: `应用「${entry.manifest.name}」实例已终止，动态命令已失效。`,
    };
  }
  if (inst.status === 'failed' || inst.status === 'stopping') {
    return {
      ok: false,
      kind: 'instance_closed',
      code: 'INSTANCE_UNAVAILABLE',
      message: `应用「${entry.manifest.name}」当前不可用，提交将被阻止。`,
    };
  }

  // Reload / retry / clearWindowCommands bumps windowCommandEpochs so stale sessions cannot
  // silently deliver into a reloaded document reusing the same windowId/instanceId.
  if (
    req.commandEpoch !== undefined &&
    (state.windowCommandEpochs?.[win.id] ?? 0) !== req.commandEpoch
  ) {
    return {
      ok: false,
      kind: 'instance_closed',
      code: 'INSTANCE_CLOSED',
      message: `应用「${entry.manifest.name}」页面已重新加载或连接已重置，原会话已失效。`,
    };
  }

  // Enforce `navigation:receive` capability for ALL dynamic commands (navigate & draft) BEFORE
  // looking up liveCmd so capability revocations report CAPABILITY_DENIED even after catalog pruning.
  if (!entry.grantedCapabilities.includes('navigation:receive')) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: 'CAPABILITY_DENIED',
      message: `应用「${entry.manifest.name}」缺少 Spotlight 导航/交互能力授权（navigation:receive），已阻止执行。`,
    };
  }

  if (
    req.lockedRequiredPermission &&
    !hasPermission(entry.grantedPermissions ?? [], req.lockedRequiredPermission)
  ) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: 'PERMISSION_DENIED',
      message: `当前账号缺少权限「${req.lockedRequiredPermission}」，已阻止执行。`,
    };
  }

  const liveCmd = (state.windowCommands[win.id] ?? []).find((c) => c.id === req.commandId);
  if (!liveCmd) {
    return {
      ok: false,
      kind: 'command_revoked',
      code: 'COMMAND_REVOKED',
      message: '该动态命令或上下文已被应用撤销，提交将被阻止。',
    };
  }

  if (
    liveCmd.requiredPermission &&
    !hasPermission(entry.grantedPermissions ?? [], liveCmd.requiredPermission)
  ) {
    return {
      ok: false,
      kind: 'permission_revoked',
      code: 'PERMISSION_DENIED',
      message: `当前账号缺少权限「${liveCmd.requiredPermission}」，已阻止执行。`,
    };
  }

  const liveMode: SpotlightCommandMode = liveCmd.mode ?? 'navigate';
  if (req.mode !== undefined && req.mode !== liveMode) {
    return {
      ok: false,
      kind: 'command_revoked',
      code: 'COMMAND_REVOKED',
      message: '该动态命令的执行模式已发生变更，与当前会话不一致，已阻止执行。',
    };
  }

  let effectiveTarget: SpotlightCommandTarget | undefined;
  let liveTargetRevision: string | undefined;
  let targetSwitched = false;
  let warningMessage: string | null = null;

  if (req.lockedTarget && !liveCmd.target) {
    return {
      ok: false,
      kind: 'target_cleared',
      code: 'TARGET_INVALID',
      message: `原目标「${req.lockedTarget.label}」所属上下文已被应用撤销，提交将被阻止。`,
    };
  }

  if (!req.lockedTarget && liveCmd.target) {
    return {
      ok: false,
      kind: 'target_switched',
      code: 'TARGET_CHANGED',
      liveTarget: liveCmd.target,
      message: `命令上下文已新增目标「${liveCmd.target.label}」，与初始无目标会话不一致，已阻止执行。`,
    };
  }

  if (req.lockedTarget && liveCmd.target) {
    if (liveCmd.target.type !== req.lockedTarget.type) {
      return {
        ok: false,
        kind: 'target_switched',
        code: 'TARGET_CHANGED',
        liveTarget: liveCmd.target,
        message: `目标类型已从「${req.lockedTarget.type}」变更为「${liveCmd.target.type}」，与原锁定目标不兼容，已阻止执行。`,
      };
    }

    if (liveCmd.target.id !== req.lockedTarget.id) {
      // Stricter policy wins: if EITHER the initial snapshot OR live registration requires
      // `active-only`, switching targets must be rejected.
      const stricterPolicy: SpotlightTargetPolicy =
        req.targetPolicy === 'active-only' || liveCmd.targetPolicy === 'active-only'
          ? 'active-only'
          : 'lock-and-revalidate';

      if (stricterPolicy === 'active-only') {
        return {
          ok: false,
          kind: 'target_switched',
          code: 'TARGET_CHANGED',
          liveTarget: liveCmd.target,
          message: `应用上下文已切换至「${liveCmd.target.label}」，原目标「${req.lockedTarget.label}」不再激活（不会静默改投新目标），提交将被阻止。`,
        };
      }

      targetSwitched = true;
      effectiveTarget = req.lockedTarget;
      warningMessage = `应用上下文已切换至「${liveCmd.target.label}」，当前输入仍锁定原目标「${req.lockedTarget.label}」（不会静默改投新目标），提交时将重新校验原目标有效性。`;
    } else {
      // Same `(type, id)`: preserve locked target verbatim (including locked revision) and
      // surface the live revision separately so the App can apply business revision checks.
      effectiveTarget = req.lockedTarget;
      liveTargetRevision = liveCmd.target.revision;
    }
  }

  // Never borrow `liveCmd.route` after the live target has switched away from `lockedTarget`.
  const candidateRoute = targetSwitched ? req.lockedRoute : (req.lockedRoute ?? liveCmd.route);
  const safeRoute =
    candidateRoute && SafeRelativeRouteSchema.safeParse(candidateRoute).success
      ? candidateRoute
      : undefined;

  return {
    ok: true,
    mode: liveMode,
    app: entry,
    window: win,
    instance: inst,
    liveCmd,
    route: safeRoute,
    target: effectiveTarget,
    liveTarget: liveCmd.target,
    liveTargetRevision,
    targetSwitched,
    warningMessage,
  };
}

/**
 * Authoritative Host-side execution re-validation for both static (manifest) and
 * dynamic (instance) Spotlight commands.
 * Re-checks session lock, catalog grant/enabled, trustMode, capabilities, live permissions,
 * instance/window liveness, command registration, mode/target compatibility, and target-lock invariants.
 * Never silently replaces `lockedTarget` with a newer active target and never borrows
 * another target's route after target switching.
 */
export function validateSpotlightCommandExecution(
  state: SystemState,
  req: SpotlightExecutionRequest
): SpotlightCommandExecutionValidation {
  const sessionErr = checkSessionAuth(req);
  if (sessionErr) {
    return {
      ok: false,
      code: sessionErr.code,
      message: sessionErr.message,
    };
  }

  if (req.source === 'manifest') {
    const entry = state.catalog[req.appId];
    if (!entry) {
      return {
        ok: false,
        code: 'APP_UNAUTHORIZED',
        message: `应用「${req.appId}」未在授权目录中，已阻止执行`,
      };
    }
    if (!entry.enabled) {
      return {
        ok: false,
        code: 'APP_DISABLED',
        message: `应用「${entry.manifest.name}」已被停用，已阻止执行`,
      };
    }
    if (!isTrustModeSpotlightEligible(entry)) {
      return {
        ok: false,
        code: 'CAPABILITY_DENIED',
        message: `应用「${entry.manifest.name}」的安全策略不允许 Spotlight 命令执行`,
      };
    }

    const decl = (entry.manifest.spotlightCommands ?? []).find((c) => c.id === req.commandId);
    if (!decl) {
      return {
        ok: false,
        code: 'COMMAND_REVOKED',
        message: '该静态命令已从应用清单中移除，无法执行',
      };
    }
    if (decl.requiredCapability && !entry.grantedCapabilities.includes(decl.requiredCapability)) {
      return {
        ok: false,
        code: 'CAPABILITY_DENIED',
        message: `应用「${entry.manifest.name}」缺少能力「${decl.requiredCapability}」，已阻止执行`,
      };
    }
    if (
      decl.requiredPermission &&
      !hasPermission(entry.grantedPermissions ?? [], decl.requiredPermission)
    ) {
      return {
        ok: false,
        code: 'PERMISSION_DENIED',
        message: `当前账号缺少权限「${decl.requiredPermission}」，已阻止执行`,
      };
    }
    const routeParsed = SafeRelativeRouteSchema.safeParse(decl.route);
    if (!routeParsed.success) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: '静态命令路由无效，已阻止跳转',
      };
    }
    return {
      ok: true,
      source: 'manifest',
      mode: 'navigate',
      app: entry,
      route: routeParsed.data,
    };
  }

  // Dynamic instance command re-validation via shared evaluator
  const evalResult = evaluateDynamicSpotlightCommand(state, req);
  if (!evalResult.ok) {
    return {
      ok: false,
      code: evalResult.code,
      message: evalResult.message,
    };
  }

  if (evalResult.mode === 'navigate') {
    if (!evalResult.route) {
      return {
        ok: false,
        code: 'INVALID_INPUT',
        message: '命令路由无效，已阻止跳转',
      };
    }
    return {
      ok: true,
      source: 'instance',
      mode: 'navigate',
      app: evalResult.app,
      window: evalResult.window,
      instance: evalResult.instance,
      route: evalResult.route,
      target: evalResult.target,
      liveTargetRevision: evalResult.liveTargetRevision,
      targetSwitched: evalResult.targetSwitched,
    };
  }

  // Draft input validation
  const text = req.inputText ?? '';
  const maxLength = evalResult.liveCmd.input?.maxLength ?? 500;
  const required = evalResult.liveCmd.input?.required ?? true;
  if (required && text.trim().length === 0) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: '请输入内容后再提交',
    };
  }
  if (text.length > maxLength) {
    return {
      ok: false,
      code: 'INVALID_INPUT',
      message: `输入内容超出最大长度限制（${maxLength} 字）`,
    };
  }

  return {
    ok: true,
    source: 'instance',
    mode: 'draft',
    app: evalResult.app,
    window: evalResult.window,
    instance: evalResult.instance,
    route: evalResult.route,
    target: evalResult.target,
    liveTargetRevision: evalResult.liveTargetRevision,
    targetSwitched: evalResult.targetSwitched,
  };
}
