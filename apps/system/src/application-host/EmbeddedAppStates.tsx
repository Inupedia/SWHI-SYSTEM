import React from 'react';
import type { GrantedApp, WindowInstance } from '@swhi/system-contracts';
import type { SystemCore } from '@swhi/system-core';
import { AppIcon, Button } from '@swhi/system-ui';
import { AlertCircle, ExternalLink, Loader2, RotateCcw } from '@swhi/system-ui/icons';

/**
 * Single launch splash for both launch phases (access credential -> controlled connection).
 * Both phases render it with the same key at the same tree position, so the app icon stays put
 * and only the status line changes.
 */
export const AppLaunchSplash: React.FC<{
  app: GrantedApp;
  message: string;
  testId: string;
}> = ({ app, message, testId }) => (
  <div
    data-testid={testId}
    role="status"
    aria-live="polite"
    className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 p-6 text-center motion-safe:animate-[swhi-splash-in_220ms_ease-out_150ms_both]"
    style={{
      background: 'var(--swhi-window-surface)',
    }}
  >
    <AppIcon
      icon={app.manifest.icon}
      name={app.manifest.name}
      size={56}
      accentColor={app.manifest.accentColor}
    />
    <div className="text-control font-semibold text-foreground">{app.manifest.name}</div>
    <span className="inline-flex items-center gap-1.5 text-supporting text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
      <span key={message} className="motion-safe:animate-[swhi-splash-in_180ms_ease-out_both]">
        {message}
      </span>
    </span>
  </div>
);

export function renderEmbeddedAppGuardState(input: {
  win: WindowInstance;
  grantedApp: GrantedApp;
  isSameOriginConflict: boolean;
  isUnloaded: boolean;
  requiresAccessEntry: boolean;
  accessError: string | null;
  accessLoading: boolean;
  accessEntry: string | undefined;
  core: SystemCore;
  onRetryAccess: () => void;
}): React.ReactElement | null {
  const {
    win,
    grantedApp,
    isSameOriginConflict,
    isUnloaded,
    requiresAccessEntry,
    accessError,
    accessLoading,
    accessEntry,
    core,
    onRetryAccess,
  } = input;

  if (grantedApp.manifest.trustMode === 'external_link') {
    return (
      <div
        data-testid={`app-host-external-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <ExternalLink className="h-8 w-8 text-primary" aria-hidden="true" />
        <div className="text-section-title font-semibold">{grantedApp.manifest.name}</div>
        <p className="max-w-md text-supporting text-muted-foreground">
          该应用配置为独立外部链接模式（external_link），不嵌入工作空间 iframe，也不建立 SDK 通信。
        </p>
        <Button
          size="sm"
          onClick={() => window.open(grantedApp.manifest.entry, '_blank', 'noopener,noreferrer')}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          在新标签页打开
        </Button>
      </div>
    );
  }

  if (grantedApp.manifest.trustMode !== 'trusted_internal' || isSameOriginConflict) {
    return (
      <div
        data-testid={`app-host-unsupported-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-section-title font-semibold">
          无法以当前安全策略启动「{grantedApp.manifest.name}」
        </div>
        <p className="max-w-md text-supporting text-muted-foreground">
          {isSameOriginConflict
            ? '受信任内部应用必须部署在独立 Origin，禁止与桌面宿主同源加载（防止绕过 iframe 沙箱隔离）。'
            : `当前阶段不支持 trustMode="${grantedApp.manifest.trustMode}"。`}
        </p>
      </div>
    );
  }

  if (win.status === 'failed') {
    return (
      <div
        data-testid={`app-host-failed-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-section-title font-semibold">「{grantedApp.manifest.name}」未能正常就绪</div>
        <p className="max-w-md text-supporting text-muted-foreground">
          {win.errorMessage ?? '应用加载或 SDK 握手失败，桌面与其他窗口不受影响。'}
        </p>
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            data-testid={`app-host-retry-${grantedApp.manifest.id}`}
            onClick={() => core.retryApp(win.instanceId, { force: true })}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {win.dirty ? '放弃未保存状态并重试加载' : '重试加载'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => core.closeWindow(win.id, { force: true })}
          >
            关闭窗口
          </Button>
        </div>
      </div>
    );
  }

  if (isUnloaded) {
    return (
      <div
        data-testid={`app-host-unloaded-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-muted-foreground"
      >
        <span className="max-w-md text-supporting">
          「{grantedApp.manifest.name}」已挂起释放内存，恢复后将按当前路径重新加载
        </span>
        <Button size="sm" onClick={() => core.restoreWindow(win.id)}>
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          立即恢复
        </Button>
      </div>
    );
  }

  if (requiresAccessEntry && accessError) {
    return (
      <div
        data-testid={`app-host-access-error-${grantedApp.manifest.id}`}
        className="flex h-full w-full flex-col items-center justify-center gap-3 bg-background p-6 text-center text-foreground"
      >
        <AlertCircle className="h-8 w-8 text-destructive" aria-hidden="true" />
        <div className="text-section-title font-semibold">无法打开「{grantedApp.manifest.name}」</div>
        <p className="max-w-md text-supporting text-muted-foreground">{accessError}</p>
        <div className="mt-1 flex gap-2">
          <Button
            size="sm"
            data-testid={`app-host-access-retry-${grantedApp.manifest.id}`}
            onClick={onRetryAccess}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            重试获取访问凭证
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => core.closeWindow(win.id, { force: true })}
          >
            关闭窗口
          </Button>
        </div>
      </div>
    );
  }

  if (requiresAccessEntry && (accessLoading || !accessEntry)) {
    return (
      <div className="relative h-full w-full">
        <AppLaunchSplash
          key="launch-splash"
          app={grantedApp}
          testId={`app-host-access-loading-${grantedApp.manifest.id}`}
          message="正在获取受信任访问凭证…"
        />
      </div>
    );
  }

  return null;
}
