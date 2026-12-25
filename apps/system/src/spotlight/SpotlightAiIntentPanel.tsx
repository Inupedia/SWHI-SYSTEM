import React from 'react';
import type { SpotlightAiIntentResponse, SpotlightAiResolvedAction } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { ArrowRight, Loader2, Sparkles } from '@swhi/system-ui/icons';
import type { ActiveSpotlightContext } from './useSpotlightAiIntent';

export const SpotlightContextBar: React.FC<{
  activeContext: ActiveSpotlightContext | null;
  appName?: string | null;
}> = ({ activeContext, appName }) => {
  if (!activeContext) return null;
  const { appId, context } = activeContext;

  return (
    <div
      data-testid="spotlight-context-preview"
      className="flex flex-wrap items-center gap-2 border-t border-foreground/10 bg-foreground/[0.025] px-5 py-2 text-caption text-muted-foreground"
    >
      <span className="font-medium text-foreground">当前窗口上下文：</span>
      <span className="rounded-md border border-border bg-secondary/70 px-1.5 py-0.5 text-foreground">
        {appName || appId}
      </span>
      <span>{context.type}</span>
      <span className="font-mono text-foreground">{context.id}</span>
      {context.label && <span className="truncate text-foreground">· {context.label}</span>}
    </div>
  );
};

export const SpotlightAiIntentCard: React.FC<{
  resolving: boolean;
  intent: SpotlightAiIntentResponse | null;
  intentError: string | null;
  executing: boolean;
  onConfirmAction: (action: SpotlightAiResolvedAction) => void;
  onDismiss: () => void;
}> = ({ resolving, intent, intentError, executing, onConfirmAction, onDismiss }) => {
  if (!resolving && !intent && !intentError) return null;

  return (
    <div
      data-testid="spotlight-ai-intent-card"
      className="border-t border-foreground/10 bg-primary/[0.05] px-5 py-3"
    >
      {resolving ? (
        <div className="flex items-center gap-2 text-supporting text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
          <span>AI 正在结合授权应用功能解析意图…</span>
        </div>
      ) : intentError ? (
        <div className="flex items-center justify-between gap-2 text-supporting text-destructive">
          <span>{intentError}</span>
          <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
            关闭
          </Button>
        </div>
      ) : intent ? (
        <div className="space-y-2.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Sparkles className="size-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-control font-semibold text-foreground">
                    {intent.matched && intent.action
                      ? `${intent.action.appName} · ${intent.action.title}`
                      : 'AI 意图建议'}
                  </span>
                  {intent.action && (
                    <span className="rounded-full border border-border bg-secondary/80 px-2 py-0.5 text-caption text-muted-foreground">
                      {intent.action.mode === 'draft' ? '填入草稿待确认' : '打开目标页面'}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-supporting text-muted-foreground">{intent.summary}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
                忽略
              </Button>
              {intent.matched && intent.action && (
                <Button
                  type="button"
                  size="xs"
                  data-testid="spotlight-ai-confirm"
                  disabled={executing}
                  onClick={() => onConfirmAction(intent.action!)}
                >
                  {executing ? '执行中…' : '确认执行'}
                  <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
                </Button>
              )}
            </div>
          </div>

          {intent.action &&
            ((intent.action.params && Object.keys(intent.action.params).length > 0) ||
              intent.action.inputText) && (
              <div className="flex flex-wrap items-center gap-1.5 pl-8 text-caption">
                {intent.action.params &&
                  Object.entries(intent.action.params).map(([key, value]) => (
                    <span
                      key={key}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-background/80 px-2 py-0.5 text-foreground"
                    >
                      <span className="text-muted-foreground">{key}:</span>
                      <span className="font-medium">{String(value)}</span>
                    </span>
                  ))}
                {intent.action.inputText && (
                  <span className="truncate rounded-full border border-border bg-background/80 px-2.5 py-0.5 text-foreground">
                    内容：{intent.action.inputText}
                  </span>
                )}
              </div>
            )}
        </div>
      ) : null}
    </div>
  );
};
