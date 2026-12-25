import React from 'react';
import type { SpotlightAiIntentResponse, SpotlightAiResolvedAction } from '@swhi/system-contracts';
import { AppIcon, Button, REDUCED_OPACITY_TRANSITION, motionTransitions } from '@swhi/system-ui';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import { ArrowRight, Compass, Loader2, Sparkles } from '@swhi/system-ui/icons';
import type { ActiveSpotlightContext } from './useSpotlightAiIntent';

export interface SpotlightQuickLookItem {
  id: string;
  title: string;
  section: string;
  subtitle: string;
  actionHint?: string;
  actionLabel?: string;
  iconToken?: string;
  accentColor?: string;
  Icon?: React.ComponentType<{ className?: string }>;
}

export const SpotlightQuickLookPane: React.FC<{
  item: SpotlightQuickLookItem;
  reduceMotion: boolean;
  onExecute: () => void;
}> = ({ item, reduceMotion, onExecute }) => (
  <aside
    aria-label="选中项预览"
    data-testid="spotlight-preview"
    className="hidden w-64 shrink-0 flex-col justify-between border-l border-foreground/10 bg-foreground/[0.03] p-5 md:flex"
  >
    <AnimatePresence mode="wait" initial={false}>
      <motion.div
        key={item.id}
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
        animate={{
          opacity: 1,
          y: 0,
          transition: reduceMotion ? REDUCED_OPACITY_TRANSITION : motionTransitions.tooltip,
        }}
        exit={
          reduceMotion
            ? { opacity: 0, transition: REDUCED_OPACITY_TRANSITION }
            : { opacity: 0, y: -4, transition: motionTransitions.dismiss }
        }
        className="flex flex-col items-center text-center"
      >
        <div className="mt-2 flex size-16 items-center justify-center">
          {item.iconToken ? (
            <AppIcon icon={item.iconToken} name={item.title} size={60} accentColor={item.accentColor} />
          ) : item.Icon ? (
            <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-foreground shadow-soft">
              <item.Icon className="size-7" />
            </div>
          ) : (
            <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-foreground shadow-soft">
              <Compass className="size-7" />
            </div>
          )}
        </div>
        <h3 className="mt-3 w-full truncate text-section-title font-semibold text-foreground">
          {item.title}
        </h3>
        <span className="mt-1 rounded-full border border-border bg-card/80 px-2.5 py-0.5 text-caption text-muted-foreground">
          {item.section}
        </span>
        <p className="mt-3 break-words text-supporting leading-relaxed text-muted-foreground">
          {item.subtitle}
        </p>
      </motion.div>
    </AnimatePresence>
    <div className="mt-4 flex items-center justify-between border-t border-border pt-3 text-caption text-muted-foreground">
      <span>{item.actionHint ?? '按 Enter 执行'}</span>
      <Button type="button" size="xs" onClick={onExecute}>
        {item.actionLabel ?? '立即打开'}
      </Button>
    </div>
  </aside>
);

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
