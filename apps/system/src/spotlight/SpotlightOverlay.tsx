import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, LayoutGroup, motion } from '@swhi/system-ui/motion';
import { selectGrantedApps } from '@swhi/system-core';
import {
  AppIcon, Button, FeedbackModal, MOTION_DURATIONS, MOTION_SPRINGS, REDUCED_OPACITY_TRANSITION, SPRING_POPOVER,
  ScrollArea, motionTransitions, pickTransition, resolveSurfaceOpener, useEffectiveReduceMotion,
} from '@swhi/system-ui';
import { ThemeSpotlightChrome } from '@swhi/system-ui/desktop-themes';
import {
  AlertTriangle, ArrowLeft, ArrowRight, Compass, LayoutGrid, Lock, LogOut,
  Minimize2, Moon, RefreshCw, Search, Send, Settings, Sun, X,
} from '@swhi/system-ui/icons';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { useWorkspace, useWorkspaceSnapshot } from '../bindings/useWorkspace';
import { useModalFocusTrap } from '../desktop/useModalFocusTrap';
import {
  defaultSpotlightRegistry,
  executeSpotlightCommand,
  type SpotlightCommandRecoveryAction,
} from './command-dispatcher';
import { collectSpotlightHits, type SpotlightProviderId } from './providers';
import { useCollaborationSpotlightHits } from './useCollaborationSpotlightHits';
import {
  buildAppSpotlightCommandEntries,
  createSpotlightInputSession,
  evaluateInputSessionStatus,
  type InputSessionLiveStatus,
  type SpotlightAppCommandEntry,
  type SpotlightInputSession,
} from './spotlight-model';

const PROVIDER_SECTION: Record<SpotlightProviderId, string> = {
  apps: '已授权应用',
  commands: '系统命令',
  files: '文件',
  messages: '消息',
  projects: '项目',
  knowledge: '知识',
  people: '人员',
};

interface SpotlightResultItem {
  id: string;
  kind: 'app-action' | 'manifest-action' | 'app' | 'command';
  mode: 'navigate' | 'draft' | 'system';
  section: string;
  badge: string;
  title: string;
  subtitle: string;
  actionHint?: string;
  actionLabel?: string;
  keywords: string[];
  iconToken?: string;
  accentColor?: string;
  Icon?: React.ComponentType<{ className?: string }>;
  execute: () => void | Promise<void>;
}

export interface SpotlightDraftComposerProps {
  session: SpotlightInputSession;
  liveStatus: InputSessionLiveStatus;
  draftText: string;
  submitting: boolean;
  executionError: string | null;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  onDraftChange: (value: string) => void;
  onCancel: () => void;
  onSubmit: () => void;
}

/**
 * Inline command input composer for `mode: 'draft'` dynamic Spotlight commands.
 * Preserves the locked target captured on entry, surfaces live context/target drift
 * warnings without silently retargeting, and displays explicit execution/rejection feedback.
 */
export const SpotlightDraftComposer: React.FC<SpotlightDraftComposerProps> = ({
  session,
  liveStatus,
  draftText,
  submitting,
  executionError,
  inputRef,
  onDraftChange,
  onCancel,
  onSubmit,
}) => {
  const { maxLength, placeholder, submitLabel, required } = session.inputSpec;
  const trimmedEmpty = required && draftText.trim().length === 0;
  const overLimit = draftText.length > maxLength;

  return (
    <div data-testid="spotlight-draft-composer" className="flex flex-col">
      <div className="flex min-h-[58px] items-center gap-3 px-5 py-2.5">
        <button
          type="button"
          aria-label="返回 Spotlight 搜索"
          data-testid="spotlight-draft-back"
          onClick={onCancel}
          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
        </button>

        <AppIcon
          icon={session.appIcon}
          name={session.appName}
          size={28}
          accentColor={session.accentColor}
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-control font-semibold text-foreground">
              {session.title}
            </span>
            {session.lockedTarget && (
              <span
                data-testid="spotlight-locked-target"
                className="inline-flex max-w-full items-center gap-1 truncate rounded-full border border-border bg-secondary/80 px-2.5 py-0.5 text-caption font-medium text-foreground"
              >
                <span className="text-muted-foreground">锁定目标：</span>
                <span className="truncate">{session.lockedTarget.label}</span>
              </span>
            )}
          </div>
          <p className="truncate text-caption text-muted-foreground">{session.subtitle}</p>
        </div>

        <kbd className="rounded-md border border-border px-1.5 py-0.5 text-caption text-muted-foreground">
          ESC 返回
        </kbd>
      </div>

      <div className="space-y-3 border-t border-foreground/10 px-5 py-4">
        {liveStatus.message && (
          <div
            role={liveStatus.severity === 'danger' ? 'alert' : 'status'}
            data-testid="spotlight-target-warning"
            className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-supporting ${
              liveStatus.severity === 'danger'
                ? 'border-destructive/30 bg-destructive/10 text-destructive'
                : 'border-warning/30 bg-warning-soft text-warning'
            }`}
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">{liveStatus.message}</span>
          </div>
        )}

        {executionError && (
          <div
            role="alert"
            data-testid="spotlight-execution-error"
            className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-supporting text-destructive"
          >
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">{executionError}</span>
          </div>
        )}

        <div className="rounded-xl border border-border bg-background/60 px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-ring">
          <input
            ref={inputRef}
            type="text"
            value={draftText}
            readOnly={submitting}
            aria-busy={submitting}
            onChange={(e) => {
              if (submitting) return;
              onDraftChange(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Enter' && !submitting) {
                e.preventDefault();
                onSubmit();
              }
            }}
            placeholder={placeholder}
            aria-label={session.title}
            data-testid="spotlight-command-input"
            className={`w-full bg-transparent text-body text-foreground placeholder:text-muted-foreground focus:outline-none ${
              submitting ? 'cursor-not-allowed opacity-60' : ''
            }`}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-3 text-caption text-muted-foreground">
            <span>将交由「{session.appName}」确认后再执行，不会静默提交</span>
            <span className={overLimit ? 'text-destructive' : undefined}>
              {draftText.length}/{maxLength}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" size="xs" onClick={onCancel}>
              返回
            </Button>
            <Button
              type="button"
              size="xs"
              data-testid="spotlight-command-submit"
              disabled={submitting || trimmedEmpty || overLimit}
              onClick={onSubmit}
            >
              <Send className="mr-1 size-3.5" aria-hidden="true" />
              {submitting ? '校验中…' : submitLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SpotlightOverlay: React.FC = () => {
  const core = useSystemCore();
  const workspace = useWorkspace();
  const open = useSystemSelector((s) => s.activeOverlay === 'spotlight');
  const catalog = useSystemSelector((s) => s.catalog);
  const transientApps = useSystemSelector((s) => s.transientApps);
  const instances = useSystemSelector((s) => s.instances);
  const windows = useSystemSelector((s) => s.windows);
  const focusedWindowId = useSystemSelector((s) => s.focusedWindowId);
  const windowCommands = useSystemSelector((s) => s.windowCommands);
  const windowCommandEpochs = useSystemSelector((s) => s.windowCommandEpochs);
  const registryVersion = useSyncExternalStore(
    defaultSpotlightRegistry.subscribe,
    defaultSpotlightRegistry.getVersion,
    defaultSpotlightRegistry.getVersion
  );
  const sessionStatus = useWorkspaceSnapshot((s) => s.session?.status ?? null);
  const isAuthenticated = sessionStatus === 'authenticated';
  const effectiveOpen = open && isAuthenticated;
  const resolvedTheme = useWorkspaceSnapshot((s) => s.resolvedTheme);
  const themeId = useWorkspaceSnapshot((s) => s.preferences.themeId);
  const frameMascotEnabled = useWorkspaceSnapshot((s) => s.preferences.immersion.frameMascotEnabled);
  const highContrast = useWorkspaceSnapshot((s) => s.preferences.accessibility.highContrast);
  const prefReduceMotion = useWorkspaceSnapshot((s) => s.preferences.accessibility.reduceMotion);
  const systemReduceMotion = useEffectiveReduceMotion();
  const reduceMotion = systemReduceMotion || prefReduceMotion;
  const reduceTransparency = useWorkspaceSnapshot(
    (s) => s.preferences.accessibility.reduceTransparency || s.preferences.material === 'solid'
  );

  const [query, setQuery] = useState('');
  const [recentQueries, setRecentQueries] = useState<string[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [activeInputSession, setActiveInputSession] = useState<SpotlightInputSession | null>(null);
  const [draftText, setDraftText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [executionError, setExecutionError] = useState<string | null>(null);
  const [recoveryAction, setRecoveryAction] = useState<SpotlightCommandRecoveryAction | null>(null);

  const rememberQuery = useCallback((value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    setRecentQueries((prev) => [trimmed, ...prev.filter((item) => item !== trimmed)].slice(0, 5));
  }, []);

  const inputRef = useRef<HTMLInputElement>(null);
  const draftInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  useModalFocusTrap(effectiveOpen, rootRef);
  const prevFocusedRef = useRef<HTMLElement | null>(null);
  const executedActionRef = useRef(false);
  const keyboardNavRef = useRef(false);
  const activeSessionIdRef = useRef<string | null>(null);
  const submitSeqRef = useRef(0);
  const inFlightSubmitRef = useRef<{
    requestId: number;
    sessionId: string;
    controller: AbortController;
  } | null>(null);

  const inFlightActionRef = useRef<AbortController | null>(null);

  const abortInFlightSubmission = useCallback(() => {
    const inflight = inFlightSubmitRef.current;
    if (inflight) {
      inFlightSubmitRef.current = null;
      inflight.controller.abort();
    }
    if (inFlightActionRef.current) {
      inFlightActionRef.current.abort();
      inFlightActionRef.current = null;
    }
    setSubmitting(false);
  }, []);

  const snapshotState = useMemo(
    () => ({
      catalog,
      transientApps,
      instances,
      windows,
      focusedWindowId,
      nextZIndex: 20,
      workArea: core.getState().workArea,
      activeOverlay: 'spotlight' as const,
      settingsOpen: false,
      settingsMinimized: false,
      activeContext: null,
      windowCommands,
      windowCommandEpochs,
    }),
    [catalog, transientApps, instances, windows, focusedWindowId, windowCommands, windowCommandEpochs, core]
  );

  const { dynamicEntries, staticEntries, focusedAppName } = useMemo(() => {
    void registryVersion;
    return buildAppSpotlightCommandEntries(snapshotState, defaultSpotlightRegistry);
  }, [snapshotState, registryVersion]);

  const liveInputStatus = useMemo<InputSessionLiveStatus>(() => {
    void registryVersion;
    return activeInputSession
      ? evaluateInputSessionStatus(snapshotState, activeInputSession, defaultSpotlightRegistry)
      : { kind: 'ok', severity: 'none', message: null };
  }, [snapshotState, activeInputSession, registryVersion]);

  const getSessionStatus = useCallback(() => {
    const status = workspace.getSnapshot().session?.status;
    if (status === 'authenticated' || status === 'locked' || status === 'unauthenticated') {
      return status;
    }
    return 'unauthenticated' as const;
  }, [workspace]);

  const isSessionLocked = useCallback(
    () => workspace.getSnapshot().session?.status === 'locked',
    [workspace]
  );

  const handleActivateAppEntry = useCallback(
    async (entry: SpotlightAppCommandEntry) => {
      if (getSessionStatus() !== 'authenticated') return;
      setExecutionError(null);
      setRecoveryAction(null);
      if (entry.mode === 'draft') {
        abortInFlightSubmission();
        const session = createSpotlightInputSession(entry);
        if (!session) {
          setExecutionError('该动态命令当前不可用，请重试');
          return;
        }
        activeSessionIdRef.current = session.sessionId;
        setActiveInputSession(session);
        setDraftText('');
        window.setTimeout(() => {
          if (activeSessionIdRef.current === session.sessionId) {
            draftInputRef.current?.focus();
          }
        }, 20);
        return;
      }

      if (inFlightActionRef.current) {
        inFlightActionRef.current.abort();
      }
      const controller = new AbortController();
      inFlightActionRef.current = controller;

      const outcome = await executeSpotlightCommand({
        core,
        isSessionLocked,
        getSessionStatus,
        signal: controller.signal,
        request:
          entry.source === 'manifest'
            ? {
                source: 'manifest',
                appId: entry.appId,
                commandId: entry.commandId,
              }
            : {
                source: 'instance',
                appId: entry.appId,
                instanceId: entry.instanceId!,
                windowId: entry.windowId!,
                commandId: entry.commandId,
                mode: 'navigate',
                lockedRoute: entry.route,
                lockedRequiredPermission: entry.requiredPermission,
                lockedTarget: entry.target,
                targetPolicy: entry.targetPolicy,
                commandEpoch: entry.commandEpoch,
                bridgeToken: entry.bridgeToken,
              },
      });
      if (inFlightActionRef.current === controller) {
        inFlightActionRef.current = null;
      }
      if (controller.signal.aborted) return;
      if (!outcome.ok && core.getState().activeOverlay === 'spotlight') {
        setExecutionError(outcome.message);
        setRecoveryAction(outcome.recovery ?? null);
      }
    },
    [core, isSessionLocked, getSessionStatus, abortInFlightSubmission]
  );

  const handleRecoveryAction = useCallback(
    async (mode: 'confirm_dirty_reload' | 'legacy_reload' | 'legacy_continue') => {
      if (!recoveryAction || getSessionStatus() !== 'authenticated') return;
      const action = recoveryAction;
      setExecutionError(null);
      setRecoveryAction(null);

      const allowDirtyReload = mode === 'confirm_dirty_reload';
      const unverifiedLegacyAction =
        mode === 'legacy_reload'
          ? ('reload' as const)
          : mode === 'legacy_continue'
            ? ('continue' as const)
            : undefined;

      const outcome = await executeSpotlightCommand({
        core,
        isSessionLocked,
        getSessionStatus,
        request:
          action.source === 'manifest'
            ? {
                source: 'manifest',
                appId: action.appId,
                commandId: action.commandId,
                allowDirtyReload,
                unverifiedLegacyAction,
              }
            : {
                source: 'instance',
                appId: action.appId,
                instanceId: action.instanceId,
                windowId: action.windowId,
                commandId: action.commandId,
                mode: 'navigate',
                lockedRoute: action.route,
                lockedRequiredPermission: action.lockedRequiredPermission,
                lockedTarget: action.lockedTarget,
                targetPolicy: action.targetPolicy,
                commandEpoch: action.commandEpoch,
                bridgeToken: action.bridgeToken,
                allowDirtyReload,
                unverifiedLegacyAction,
              },
      });
      if (!outcome.ok && core.getState().activeOverlay === 'spotlight') {
        setExecutionError(outcome.message);
        setRecoveryAction(outcome.recovery ?? null);
      }
    },
    [recoveryAction, core, isSessionLocked, getSessionStatus]
  );

  const handleSubmitDraft = useCallback(async () => {
    if (!activeInputSession || submitting) return;
    if (getSessionStatus() !== 'authenticated') return;

    abortInFlightSubmission();
    const session = activeInputSession;
    const requestId = ++submitSeqRef.current;
    const controller = new AbortController();
    inFlightSubmitRef.current = {
      requestId,
      sessionId: session.sessionId,
      controller,
    };

    setExecutionError(null);
    setSubmitting(true);
    try {
      const outcome = await executeSpotlightCommand({
        core,
        isSessionLocked,
        getSessionStatus,
        signal: controller.signal,
        request: {
          source: 'instance',
          appId: session.appId,
          instanceId: session.instanceId,
          windowId: session.windowId,
          commandId: session.commandId,
          mode: session.mode,
          lockedRoute: session.lockedRoute,
          lockedRequiredPermission: session.lockedRequiredPermission,
          lockedTarget: session.lockedTarget,
          targetPolicy: session.targetPolicy,
          commandEpoch: session.commandEpoch,
          bridgeToken: session.bridgeToken,
          inputText: draftText,
        },
      });

      const stillCurrent =
        inFlightSubmitRef.current?.requestId === requestId &&
        activeSessionIdRef.current === session.sessionId &&
        !controller.signal.aborted;
      if (!stillCurrent) {
        return;
      }
      inFlightSubmitRef.current = null;
      setSubmitting(false);

      if (outcome.ok) {
        executedActionRef.current = true;
        activeSessionIdRef.current = null;
        setActiveInputSession(null);
        setDraftText('');
      } else {
        setExecutionError(outcome.message);
      }
    } catch {
      const stillCurrent =
        inFlightSubmitRef.current?.requestId === requestId &&
        activeSessionIdRef.current === session.sessionId &&
        !controller.signal.aborted;
      if (stillCurrent) {
        inFlightSubmitRef.current = null;
        setSubmitting(false);
        setExecutionError('命令执行时发生异常，请重试');
      }
    }
  }, [
    activeInputSession,
    submitting,
    core,
    isSessionLocked,
    getSessionStatus,
    abortInFlightSubmission,
    draftText,
  ]);

  const { appActionItems, manifestActionItems, systemItems } = useMemo(() => {
    const appActions: SpotlightResultItem[] = dynamicEntries.map((entry) => ({
      id: entry.id,
      kind: 'app-action',
      mode: entry.mode,
      section: entry.section,
      badge: entry.badge,
      title: entry.title,
      subtitle: entry.subtitle,
      actionHint: entry.mode === 'draft' ? '按 Enter 输入内容' : '按 Enter 执行',
      actionLabel: entry.mode === 'draft' ? '输入内容' : '立即打开',
      keywords: entry.keywords,
      Icon: entry.mode === 'draft' ? Send : Compass,
      execute: () => handleActivateAppEntry(entry),
    }));

    const manifestActions: SpotlightResultItem[] = staticEntries.map((entry) => ({
      id: entry.id,
      kind: 'manifest-action',
      mode: 'navigate',
      section: entry.section,
      badge: entry.badge,
      title: entry.title,
      subtitle: entry.subtitle,
      actionHint: entry.running ? '按 Enter 跳转' : '按 Enter 唤醒应用',
      actionLabel: entry.running ? '立即跳转' : '唤醒并打开',
      keywords: entry.keywords,
      iconToken: entry.appIcon,
      accentColor: entry.accentColor,
      execute: () => handleActivateAppEntry(entry),
    }));

    const granted = selectGrantedApps(snapshotState);

    const appItems: SpotlightResultItem[] = granted.map((entry) => ({
      id: `app:${entry.manifest.id}`,
      kind: 'app',
      mode: 'navigate',
      section: '已授权应用',
      badge: '应用',
      title: entry.manifest.name,
      subtitle: entry.manifest.description || entry.manifest.id,
      keywords: [
        entry.manifest.name,
        entry.manifest.id,
        entry.manifest.description,
        ...entry.manifest.aliases,
      ],
      iconToken: entry.manifest.icon,
      accentColor: entry.manifest.accentColor,
      execute: () => {
        core.launchApp(entry.manifest.id);
      },
    }));

    const commands: SpotlightResultItem[] = [
      {
        id: 'cmd:settings',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '系统设置',
        subtitle: '外观、壁纸、程序坞与账户会话配置',
        keywords: ['设置', 'shezhi', 'settings', 'preferences', '偏好', '主题', '壁纸'],
        Icon: Settings,
        execute: () => {
          core.setOverlay('none');
          core.setSettingsOpen(true);
        },
      },
      {
        id: 'cmd:launchpad',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '打开启动台',
        subtitle: '浏览全部已授权业务应用',
        keywords: ['启动台', 'qidongtai', 'launchpad', 'apps', '应用'],
        Icon: LayoutGrid,
        execute: () => core.setOverlay('launchpad'),
      },
      {
        id: 'cmd:mission-control',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '打开调度中心（Mission Control）',
        subtitle: '总览全部打开与最小化窗口并快速切换',
        keywords: ['调度中心', 'diaoduzhongxin', 'mission', 'control', 'windows', '窗口总览', 'f3'],
        Icon: LayoutGrid,
        execute: () => core.setOverlay('mission-control'),
      },
      {
        id: 'cmd:app-switcher',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '打开应用切换器',
        subtitle: '快速切换当前已运行窗口（快捷键 Alt+`）',
        keywords: ['应用切换器', 'qiehuan', 'switcher', 'alt', 'windows'],
        Icon: LayoutGrid,
        execute: () => {
          core.setOverlay('none');
          window.dispatchEvent(new CustomEvent('swhi-open-app-switcher'));
        },
      },
      {
        id: 'cmd:toggle-theme',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: resolvedTheme === 'dark' ? '切换为浅色外观' : '切换为深色外观',
        subtitle: '立即切换系统主题并持久化至用户偏好',
        keywords: ['主题', 'zhuti', 'theme', 'dark', 'light', '深色', '浅色'],
        Icon: resolvedTheme === 'dark' ? Sun : Moon,
        execute: () => {
          workspace.updatePreferences((prev) => ({
            ...prev,
            theme: resolvedTheme === 'dark' ? 'light' : 'dark',
          }));
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:show-desktop',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '显示桌面',
        subtitle: '最小化全部已打开窗口',
        keywords: ['桌面', 'zhuomian', 'desktop', 'minimize', '最小化'],
        Icon: Minimize2,
        execute: () => {
          core.minimizeAllWindows();
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:refresh-catalog',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '刷新应用目录',
        subtitle: '向平台服务同步最新授权应用',
        keywords: ['刷新', 'shuaxin', 'refresh', 'catalog', '同步'],
        Icon: RefreshCw,
        execute: () => {
          void workspace.refreshCatalog();
          core.setOverlay('none');
        },
      },
      {
        id: 'cmd:lock',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '锁定屏幕',
        subtitle: '服务端锁定当前会话，需密码重新解锁',
        keywords: ['锁屏', 'suoping', 'lock', 'privacy'],
        Icon: Lock,
        execute: () => {
          core.setOverlay('none');
          void workspace.lock();
        },
      },
      {
        id: 'cmd:logout',
        kind: 'command',
        mode: 'system',
        section: '系统命令',
        badge: '命令',
        title: '退出登录',
        subtitle: '撤销当前会话并清理本地敏感状态',
        keywords: ['退出', 'tuichu', 'logout', 'signout'],
        Icon: LogOut,
        execute: () => {
          core.setOverlay('none');
          void workspace.logout();
        },
      },
    ];

    return {
      appActionItems: appActions,
      manifestActionItems: manifestActions,
      systemItems: [...appItems, ...commands],
    };
  }, [
    dynamicEntries,
    staticEntries,
    snapshotState,
    core,
    workspace,
    resolvedTheme,
    handleActivateAppEntry,
  ]);

  const enabledAppIds = useMemo(() => selectGrantedApps(snapshotState).map((a) => a.manifest.id), [snapshotState]);
  const collabHits = useCollaborationSpotlightHits({
    open: effectiveOpen, query, enabledAppIds,
    onLaunchApp: (appId, route) => { core.launchApp(appId, route ? { route } : undefined); core.setOverlay('none'); },
    onPreviewFile: (ref) => { core.setOverlay('none'); workspace.filesIntentRouter.openReference('preview', ref); },
  });
  const results = useMemo(() => {
    const extensionItems: SpotlightResultItem[] = [...collectSpotlightHits(query, 8), ...collabHits].map((hit) => ({
      id: `ext:${hit.providerId}:${hit.id}`,
      kind: 'command',
      mode: 'system',
      section: PROVIDER_SECTION[hit.providerId],
      badge: PROVIDER_SECTION[hit.providerId],
      title: hit.title,
      subtitle: hit.subtitle,
      keywords: [hit.title, hit.subtitle, ...hit.keywords],
      execute: () => { hit.execute(); core.setOverlay('none'); },
    }));
    const q = query.trim().toLowerCase();
    if (!q) {
      const head = appActionItems.length > 0
        ? [...appActionItems.slice(0, 7), ...manifestActionItems.slice(0, 4), ...systemItems.slice(0, 5)]
        : [...manifestActionItems.slice(0, 6), ...systemItems.slice(0, 8)];
      return [...head, ...extensionItems].slice(0, 24);
    }
    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = (item: SpotlightResultItem) => tokens.every((token) => item.keywords.some((kw) => kw.toLowerCase().includes(token)));
    return [...appActionItems.filter(matches), ...manifestActionItems.filter(matches), ...systemItems.filter(matches), ...extensionItems].slice(0, 24);
  }, [appActionItems, manifestActionItems, systemItems, collabHits, query, core]);

  useEffect(() => {
    return () => {
      activeSessionIdRef.current = null;
      abortInFlightSubmission();
    };
  }, [abortInFlightSubmission]);

  useEffect(() => {
    if (effectiveOpen) {
      executedActionRef.current = false;
      prevFocusedRef.current = resolveSurfaceOpener(
        rootRef.current,
        '[aria-controls="spotlight-overlay"]'
      );
      activeSessionIdRef.current = null;
      abortInFlightSubmission();
      setQuery('');
      setActiveIndex(0);
      setActiveInputSession(null);
      setDraftText('');
      setExecutionError(null);
      setRecoveryAction(null);
      // Cancel on close: a delayed focus could otherwise land after the overlay
      // is dismissed and steal focus from the restored opener.
      const focusTimer = window.setTimeout(() => {
        window.focus();
        inputRef.current?.focus();
      }, 30);
      return () => window.clearTimeout(focusTimer);
    }
    activeSessionIdRef.current = null;
    abortInFlightSubmission();
    setQuery('');
    setActiveInputSession(null);
    setDraftText('');
    setExecutionError(null);
    setRecoveryAction(null);
    if (prevFocusedRef.current) {
      if (!executedActionRef.current && prevFocusedRef.current.isConnected) {
        prevFocusedRef.current.focus?.({ preventScroll: true });
      }
      prevFocusedRef.current = null;
    } else if (
      document.activeElement instanceof HTMLElement &&
      rootRef.current?.contains(document.activeElement)
    ) {
      // Release focus immediately on close so exiting <input> never blocks global shortcuts (e.g. F3)
      document.activeElement.blur();
    }
    return undefined;
  }, [effectiveOpen, abortInFlightSubmission]);

  // Uniformly exit Spotlight, clear draft input, and abort in-flight submissions whenever
  // the session leaves `authenticated` (including cross-tab lock / 423 lock / logout).
  useEffect(() => {
    if (isAuthenticated) return;
    activeSessionIdRef.current = null;
    abortInFlightSubmission();
    setQuery('');
    setActiveInputSession(null);
    setDraftText('');
    setExecutionError(null);
    setRecoveryAction(null);
    if (core.getState().activeOverlay === 'spotlight') {
      core.setOverlay('none');
    }
  }, [isAuthenticated, abortInFlightSubmission, core]);

  useEffect(() => {
    setActiveIndex(0);
    setExecutionError(null);
    setRecoveryAction(null);
  }, [query]);

  // Clamp activeIndex if dynamic results shrink while Spotlight is open
  useEffect(() => {
    if (results.length === 0) {
      if (activeIndex !== 0) setActiveIndex(0);
    } else if (activeIndex >= results.length) {
      setActiveIndex(results.length - 1);
    }
  }, [results.length, activeIndex]);

  const executeItem = useCallback(
    (item: SpotlightResultItem) => {
      if (item.mode !== 'draft') {
        executedActionRef.current = true;
      }
      rememberQuery(query);
      void item.execute();
    },
    [query, rememberQuery]
  );

  const exitDraftComposer = useCallback(() => {
    activeSessionIdRef.current = null;
    abortInFlightSubmission();
    setActiveInputSession(null);
    setDraftText('');
    setExecutionError(null);
    window.setTimeout(() => {
      if (core.getState().activeOverlay === 'spotlight' && getSessionStatus() === 'authenticated') {
        inputRef.current?.focus();
      }
    }, 20);
  }, [abortInFlightSubmission, core, getSessionStatus]);

  useEffect(() => {
    if (!effectiveOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // Never intercept LockScreen / Login keyboard input if session already left authenticated.
      if (workspace.getSnapshot().session?.status !== 'authenticated') return;
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        if (activeInputSession) {
          exitDraftComposer();
        } else {
          core.setOverlay('none');
        }
        return;
      }
      if (activeInputSession) return;
      if (e.key === 'ArrowDown' && results.length > 0) {
        e.preventDefault();
        keyboardNavRef.current = true;
        setActiveIndex((i) => (i + 1) % results.length);
      } else if (e.key === 'ArrowUp' && results.length > 0) {
        e.preventDefault();
        keyboardNavRef.current = true;
        setActiveIndex((i) => (i - 1 + results.length) % results.length);
      } else if (e.key === 'Enter' && results[activeIndex]) {
        e.preventDefault();
        executeItem(results[activeIndex]!);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [
    effectiveOpen,
    workspace,
    results,
    activeIndex,
    core,
    query,
    executeItem,
    activeInputSession,
    exitDraftComposer,
  ]);

  useEffect(() => {
    if (!effectiveOpen || !listRef.current || activeInputSession) return;
    const activeEl = listRef.current.querySelector<HTMLElement>('[aria-selected="true"]');
    activeEl?.scrollIntoView({ block: 'nearest' });
  }, [effectiveOpen, activeIndex, activeInputSession]);

  const activeItem = results[activeIndex] ?? null;
  const activeOptionId = activeItem ? `spotlight-option-${activeIndex}` : undefined;
  const listboxId = 'spotlight-results-listbox';

  // Immediately unmount Spotlight DOM (skipping exit animation) whenever the session is
  // locked or unauthenticated so draft text never lingers in DOM behind LockScreen.
  if (!isAuthenticated) {
    return null;
  }

  return (
    <AnimatePresence>
      {effectiveOpen && (
        <motion.div
          key="spotlight-root"
          ref={rootRef}
          id="spotlight-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Spotlight 全局搜索"
          data-testid="spotlight-overlay"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 1,
            pointerEvents: 'none',
            transition: { duration: reduceMotion ? 0.08 : MOTION_DURATIONS.dismiss },
          }}
          className="fixed inset-0 z-[var(--z-spotlight)] flex items-start justify-center px-4 pt-[13vh]"
        >
          {/* Separate opacity-only backdrop so GPU never stalls on frame 1 */}
          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{
              opacity: 1,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.view,
            }}
            exit={{
              opacity: 0,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.dismiss,
            }}
            onClick={() => core.setOverlay('none')}
            className="absolute inset-0"
            style={{
              background: reduceTransparency ? 'rgba(6, 10, 18, 0.56)' : 'rgba(6, 10, 18, 0.26)',
              WebkitBackdropFilter: reduceTransparency ? 'none' : 'blur(16px) saturate(145%)',
              backdropFilter: reduceTransparency ? 'none' : 'blur(16px) saturate(145%)',
              willChange: 'opacity',
            }}
          />

          <motion.div
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -20, scale: 0.94 }}
            animate={{
              opacity: 1,
              y: 0,
              scale: 1,
              transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : SPRING_POPOVER,
            }}
            exit={
              reduceMotion
                ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                : {
                    opacity: 0,
                    y: -12,
                    scale: 0.96,
                    transition: motionTransitions.dismiss,
                  }
            }
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-3xl overflow-visible rounded-2xl text-foreground"
            style={{ transformOrigin: 'top center', willChange: 'transform, opacity' }}
          >
            <ThemeSpotlightChrome
              themeId={themeId}
              gazeX={Math.max(-0.85, Math.min(0.85, ((activeInputSession ? draftText.length : query.length) / 22) * 1.7 - 0.85))}
              gazeY={results.length > 1 ? (activeIndex / (results.length - 1)) * 1.2 - 0.5 : -0.15}
              mood={
                (activeInputSession ? draftText : query).trim().length === 0
                  ? 'idle'
                  : results.length === 0 && !activeInputSession
                    ? 'empty'
                    : 'found'
              }
              enabled={frameMascotEnabled}
              reduceMotion={reduceMotion}
              highContrast={highContrast}
            />
            <div className="swhi-glass-clear relative z-10 overflow-hidden rounded-2xl text-foreground">
            {activeInputSession ? (
              <SpotlightDraftComposer
                session={activeInputSession}
                liveStatus={liveInputStatus}
                draftText={draftText}
                submitting={submitting}
                executionError={executionError}
                inputRef={draftInputRef}
                onDraftChange={(value) => {
                  if (submitting) return;
                  setDraftText(value);
                  if (executionError) setExecutionError(null);
                }}
                onCancel={exitDraftComposer}
                onSubmit={() => {
                  void handleSubmitDraft();
                }}
              />
            ) : (
              <>
                <div className="flex h-[58px] items-center gap-3 px-5">
                  <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <input
                    ref={inputRef}
                    role="combobox"
                    aria-autocomplete="list"
                    aria-expanded={results.length > 0}
                    aria-controls={listboxId}
                    aria-activedescendant={activeOptionId}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      focusedAppName
                        ? `搜索「${focusedAppName}」功能、应用入口或系统命令…`
                        : '搜索已授权应用、快捷入口或系统命令…（支持中英文/拼音）'
                    }
                    aria-label="Spotlight 搜索框"
                    data-testid="spotlight-input"
                    className="flex-1 bg-transparent text-body text-foreground placeholder:text-muted-foreground focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      aria-label="清空搜索内容"
                      onClick={() => {
                        setQuery('');
                        inputRef.current?.focus();
                      }}
                      className="flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                    </button>
                  )}
                  {focusedAppName && (
                    <span className="hidden shrink-0 rounded-full border border-border bg-secondary/70 px-2 py-0.5 text-caption font-medium text-muted-foreground sm:inline-block">
                      已载入 {focusedAppName}
                    </span>
                  )}
                  <kbd className="rounded-md border border-border px-1.5 py-0.5 text-caption text-muted-foreground">
                    ESC
                  </kbd>
                </div>

                <FeedbackModal
                  open={Boolean(executionError)}
                  resetKey={`${executionError ?? ''}:${recoveryAction?.kind ?? ''}`}
                  tone="error"
                  title="命令执行受阻"
                  message={executionError ?? ''}
                  testId="spotlight-execution-error"
                  onDismiss={() => {
                    setExecutionError(null);
                    setRecoveryAction(null);
                  }}
                  action={
                    recoveryAction ? (
                      <>
                        {recoveryAction.kind === 'dirty_reload' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            data-testid="spotlight-confirm-dirty-reload"
                            onClick={() => {
                              void handleRecoveryAction('confirm_dirty_reload');
                            }}
                          >
                            放弃未保存内容并重新加载
                          </Button>
                        )}
                        {recoveryAction.kind === 'unverified_legacy' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant={recoveryAction.dirty ? 'destructive' : 'default'}
                              data-testid="spotlight-legacy-reload"
                              onClick={() => {
                                void handleRecoveryAction('legacy_reload');
                              }}
                            >
                              {recoveryAction.dirty ? '重新加载（需确认未保存内容）' : '重新加载并打开'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              data-testid="spotlight-legacy-continue"
                              onClick={() => {
                                void handleRecoveryAction('legacy_continue');
                              }}
                            >
                              继续尝试直接跳转
                            </Button>
                          </>
                        )}
                      </>
                    ) : undefined
                  }
                />

                <div className="flex border-t border-foreground/10">
                  <ScrollArea className="max-h-[54vh] min-w-0 flex-1">
                    <LayoutGroup id="spotlight-results">
                      <div ref={listRef} className="p-2">
                        {!query.trim() && recentQueries.length > 0 && (
                          <div className="mb-2 flex flex-wrap items-center gap-1.5 px-2 pt-1">
                            <span className="text-caption text-muted-foreground">最近搜索</span>
                            {recentQueries.map((item) => (
                              <Button
                                key={item}
                                type="button"
                                variant="secondary"
                                size="xs"
                                onClick={() => {
                                  setQuery(item);
                                  inputRef.current?.focus();
                                }}
                                className="h-6 rounded-full px-2 py-0.5 text-caption"
                              >
                                {item}
                              </Button>
                            ))}
                          </div>
                        )}
                        {results.length === 0 && (
                          <div
                            role="status"
                            className="px-4 py-6 text-center text-control text-muted-foreground"
                          >
                            未找到与「{query}」匹配的应用功能或系统命令
                          </div>
                        )}
                        <ul
                          id={listboxId}
                          role="listbox"
                          aria-label="搜索结果"
                          className={results.length === 0 ? 'hidden' : 'space-y-0.5'}
                        >
                          {results.map((item, idx) => {
                            const active = idx === activeIndex;
                            const optionId = `spotlight-option-${idx}`;
                            const showSectionHeader =
                              idx === 0 || results[idx - 1]?.section !== item.section;
                            return (
                              <React.Fragment key={item.id}>
                                {showSectionHeader && (
                                  <li
                                    role="presentation"
                                    className={`px-3 pb-1 text-caption font-semibold text-muted-foreground ${
                                      idx === 0 ? 'pt-1' : 'pt-2.5'
                                    }`}
                                  >
                                    {item.section}
                                  </li>
                                )}
                                <li
                                  id={optionId}
                                  role="option"
                                  aria-selected={active}
                                  data-testid={`spotlight-item-${item.id}`}
                                  onMouseDown={(e) => {
                                    e.preventDefault();
                                  }}
                                  onMouseMove={() => {
                                    if (keyboardNavRef.current) {
                                      keyboardNavRef.current = false;
                                    }
                                    if (activeIndex !== idx) setActiveIndex(idx);
                                  }}
                                  onClick={() => executeItem(item)}
                                  className={`relative flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
                                    active
                                      ? 'text-primary-foreground'
                                      : 'text-foreground hover:bg-secondary/60'
                                  }`}
                                >
                                  {active && (
                                    <motion.span
                                      aria-hidden="true"
                                      layoutId="spotlight-active-highlight"
                                      transition={pickTransition(
                                        reduceMotion,
                                        MOTION_SPRINGS.selection
                                      )}
                                      className="pointer-events-none absolute inset-0 rounded-xl bg-primary shadow-soft"
                                    />
                                  )}
                                  <span className="relative z-10 flex w-full items-center gap-3">
                                    {item.iconToken ? (
                                      <AppIcon
                                        icon={item.iconToken}
                                        name={item.title}
                                        size={34}
                                        accentColor={item.accentColor}
                                      />
                                    ) : item.Icon ? (
                                      <div
                                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                          active ? 'bg-white/20' : 'bg-secondary'
                                        }`}
                                      >
                                        <item.Icon className="h-4 w-4" />
                                      </div>
                                    ) : null}
                                    <div className="min-w-0 flex-1">
                                      <div className="truncate text-control font-medium">
                                        {item.title}
                                      </div>
                                      <div
                                        className={`truncate text-caption ${
                                          active
                                            ? 'text-primary-foreground/80'
                                            : 'text-muted-foreground'
                                        }`}
                                      >
                                        {item.subtitle}
                                      </div>
                                    </div>
                                    <span
                                      className={`shrink-0 rounded-md px-1.5 py-0.5 text-caption ${
                                        active
                                          ? 'bg-white/15 text-primary-foreground/90'
                                          : 'bg-secondary/70 text-muted-foreground'
                                      }`}
                                    >
                                      {item.badge}
                                    </span>
                                    <ArrowRight
                                      className={`h-4 w-4 shrink-0 ${active ? 'opacity-100' : 'opacity-0'}`}
                                      aria-hidden="true"
                                    />
                                  </span>
                                </li>
                              </React.Fragment>
                            );
                          })}
                        </ul>
                      </div>
                    </LayoutGroup>
                  </ScrollArea>

                  {/* macOS Spotlight Quick Look Preview Pane */}
                  {activeItem && (
                    <aside
                      aria-label="选中项预览"
                      data-testid="spotlight-preview"
                      className="hidden w-64 shrink-0 flex-col justify-between border-l border-foreground/10 bg-foreground/[0.03] p-5 md:flex"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        <motion.div
                          key={activeItem.id}
                          initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
                          animate={{
                            opacity: 1,
                            y: 0,
                            transition: reduceMotion
                              ? REDUCED_OPACITY_TRANSITION
                              : motionTransitions.tooltip,
                          }}
                          exit={
                            reduceMotion
                              ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
                              : { opacity: 0, y: -4, transition: motionTransitions.dismiss }
                          }
                          className="flex flex-col items-center text-center"
                        >
                          <div className="mt-2 flex size-16 items-center justify-center">
                            {activeItem.iconToken ? (
                              <AppIcon
                                icon={activeItem.iconToken}
                                name={activeItem.title}
                                size={60}
                                accentColor={activeItem.accentColor}
                              />
                            ) : activeItem.Icon ? (
                              <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-foreground shadow-soft">
                                <activeItem.Icon className="size-7" />
                              </div>
                            ) : (
                              <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-foreground shadow-soft">
                                <Compass className="size-7" />
                              </div>
                            )}
                          </div>
                          <h3 className="mt-3 w-full truncate text-section-title font-semibold text-foreground">
                            {activeItem.title}
                          </h3>
                          <span className="mt-1 rounded-full border border-border bg-card/80 px-2.5 py-0.5 text-caption text-muted-foreground">
                            {activeItem.section}
                          </span>
                          <p className="mt-3 break-words text-supporting leading-relaxed text-muted-foreground">
                            {activeItem.subtitle}
                          </p>
                        </motion.div>
                      </AnimatePresence>
                      <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-caption text-muted-foreground">
                        <span>{activeItem.actionHint ?? '按 Enter 执行'}</span>
                        <Button
                          type="button"
                          size="xs"
                          onClick={() => executeItem(activeItem)}
                        >
                          {activeItem.actionLabel ?? '立即打开'}
                        </Button>
                      </div>
                    </aside>
                  )}
                </div>
              </>
            )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
