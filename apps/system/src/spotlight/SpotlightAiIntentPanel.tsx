import React from 'react';
import type {
  AiClientAction,
  AiPlanExecutionRecord,
  FileRef,
  SpotlightAiIntentResponse,
  SpotlightAiResolvedAction,
  SpotlightAiRunResponse,
} from '@swhi/system-contracts';
import {
  AiMarkdownResponse,
  AiToolOutputCard,
  AppIcon,
  Button,
  REDUCED_OPACITY_TRANSITION,
  ToneBadge,
  motionTransitions,
} from '@swhi/system-ui';
import {
  AlertCircle,
  ArrowRight,
  Check,
  Compass,
  Eye,
  FolderOpen,
  Loader2,
  ShieldAlert,
  Sparkles,
} from '@swhi/system-ui/icons';
import { AnimatePresence, motion } from '@swhi/system-ui/motion';
import type { ActiveSpotlightContext } from './useSpotlightAiIntent';

export const SpotlightContextBar: React.FC<{
  activeContext: ActiveSpotlightContext | null;
  appName?: string | null;
}> = ({ activeContext, appName }) => {
  if (!activeContext) return null;
  const { appId, context } = activeContext;
  const selectedCount =
    Array.isArray(context.selectionIds) && context.selectionIds.length > 0
      ? context.selectionIds.length
      : typeof context.attributes?.selectedCount === 'number'
        ? context.attributes.selectedCount
        : 0;

  return (
    <div
      data-testid="spotlight-context-preview"
      className="flex flex-wrap items-center gap-2 border-t border-foreground/10 bg-foreground/[0.025] px-5 py-2 text-caption text-muted-foreground"
    >
      <span className="font-medium text-foreground">当前窗口上下文：</span>
      <span className="rounded-md border border-border bg-secondary/70 px-1.5 py-0.5 text-foreground">
        {appName || appId}
      </span>
      <span className="font-mono text-foreground">{context.id}</span>
      {context.label && (
        <span className="truncate font-medium text-foreground">· {context.label}</span>
      )}
      {selectedCount > 0 && <ToneBadge tone="brand">已选 {selectedCount} 项</ToneBadge>}
    </div>
  );
};

export interface SpotlightQuickLookItem {
  id: string;
  title: string;
  subtitle: string;
  section: string;
  iconToken?: string;
  accentColor?: string;
  Icon?: React.ComponentType<{ className?: string }>;
  actionHint?: string;
  actionLabel?: string;
}

export const SpotlightQuickLookPane: React.FC<{
  activeItem: SpotlightQuickLookItem | null;
  reduceMotion: boolean;
  onExecute: () => void;
}> = ({ activeItem, reduceMotion, onExecute }) => {
  if (!activeItem) return null;

  return (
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
        <Button type="button" size="xs" onClick={onExecute}>
          {activeItem.actionLabel ?? '立即打开'}
        </Button>
      </div>
    </aside>
  );
};

export const SpotlightAiIntentCard: React.FC<{
  resolving: boolean;
  intent: SpotlightAiIntentResponse | null;
  runResult?: SpotlightAiRunResponse | null;
  intentError: string | null;
  executing: boolean;
  committingPlanToken?: string | null;
  committedPlanTokens?: ReadonlySet<string>;
  planStates?: Readonly<Record<string, AiPlanExecutionRecord>>;
  workbenchHandoff?: {
    action: SpotlightAiResolvedAction | null;
    fallbackRoute: string;
  };
  onConfirmAction: (action: SpotlightAiResolvedAction) => void;
  onConfirmPlan?: (planToken: string) => void;
  onPreviewFile?: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenDirectory?: (locationId: string, folderId?: string | null) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onRunClientAction?: (action: AiClientAction) => void;
  onDismiss: () => void;
}> = ({
  resolving,
  intent,
  runResult,
  intentError,
  executing,
  committingPlanToken,
  committedPlanTokens,
  planStates,
  workbenchHandoff,
  onConfirmAction,
  onConfirmPlan,
  onPreviewFile,
  onRevealFile,
  onOpenDirectory,
  onOpenApp,
  onRunClientAction,
  onDismiss,
}) => {
  if (!resolving && !intent && !runResult && !intentError) return null;

  const resolvedAction = runResult?.legacyAction ?? (intent?.matched ? intent.action : null);

  return (
    <div
      data-testid="spotlight-ai-intent-card"
      className="max-h-[60vh] overflow-y-auto border-t border-foreground/10 bg-primary/[0.04] px-5 py-3.5"
    >
      {resolving ? (
        <div className="flex items-center gap-2 text-supporting text-muted-foreground">
          <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
          <span>AI 正在结合当前窗口上下文与已授权应用工具执行分析…</span>
        </div>
      ) : intentError ? (
        <div className="flex items-center justify-between gap-2 text-supporting text-destructive">
          <span>{intentError}</span>
          <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
            关闭
          </Button>
        </div>
      ) : runResult ? (
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <Sparkles className="size-3.5" aria-hidden="true" />
              </span>
              <div className="min-w-0 space-y-1.5">
                {runResult.steps.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {runResult.steps.map((step) => (
                      <span
                        key={step.callId}
                        className="inline-flex items-center gap-1 rounded-full border border-border bg-card/85 px-2 py-0.5 text-caption text-muted-foreground"
                      >
                        {step.status === 'error' ? (
                          <AlertCircle className="size-3 text-destructive" aria-hidden="true" />
                        ) : step.status === 'awaiting_confirmation' ? (
                          <ShieldAlert className="size-3 text-primary" aria-hidden="true" />
                        ) : (
                          <Check className="size-3 text-primary" aria-hidden="true" />
                        )}
                        <span>
                          {step.appName} · {step.title}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
                <div className="text-supporting text-foreground">
                  <AiMarkdownResponse content={runResult.content} />
                </div>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {runResult.clientActions.map((act, idx) => {
                if (!onRunClientAction) return null;
                const label =
                  act.title ||
                  (act.type === 'files.preview'
                    ? '打开预览'
                    : act.type === 'files.reveal' || act.type === 'files.open_directory'
                      ? '前往目录'
                      : '打开页面');
                return (
                  <Button
                    key={`${act.type}-${idx}`}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => onRunClientAction(act)}
                  >
                    {act.type === 'files.preview' ? (
                      <Eye className="mr-1 size-3.5" aria-hidden="true" />
                    ) : (
                      <FolderOpen className="mr-1 size-3.5" aria-hidden="true" />
                    )}
                    {label}
                  </Button>
                );
              })}
              {resolvedAction && (
                <Button
                  type="button"
                  size="xs"
                  data-testid="spotlight-ai-confirm"
                  disabled={executing}
                  onClick={() => onConfirmAction(resolvedAction)}
                >
                  {executing ? '执行中…' : '确认执行'}
                  <ArrowRight className="ml-1 size-3.5" aria-hidden="true" />
                </Button>
              )}
              {(workbenchHandoff?.action || onOpenApp) && (
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  data-testid="spotlight-ai-handoff-workbench"
                  onClick={() => {
                    if (workbenchHandoff?.action) {
                      onConfirmAction(workbenchHandoff.action);
                    } else if (onOpenApp) {
                      onOpenApp('ai.workspace', workbenchHandoff?.fallbackRoute ?? '/workbench');
                    }
                  }}
                >
                  转入工作台
                </Button>
              )}
              <Button type="button" variant="ghost" size="xs" onClick={onDismiss}>
                重置会话
              </Button>
            </div>
          </div>

          <div className="pl-8 text-caption text-muted-foreground">
            支持在当前面板直接输入下一句继续追问（如“打开第二个”），按 <kbd className="rounded border border-border px-1">Tab</kbd> 接续执行；关闭 Spotlight 后临时上下文自动清空。
          </div>

          {runResult.outputs.length > 0 && (
            <div className="space-y-2.5 pl-8">
              {runResult.outputs.map((output, idx) => (
                <AiToolOutputCard
                  key={`${output.renderer}-${idx}`}
                  output={output}
                  onPreviewFile={onPreviewFile}
                  onRevealFile={onRevealFile}
                  onOpenDirectory={onOpenDirectory}
                  onOpenApp={onOpenApp}
                  onConfirmPlan={onConfirmPlan}
                  committingPlanToken={committingPlanToken}
                  committedPlanTokens={committedPlanTokens}
                  planStates={planStates}
                />
              ))}
            </div>
          )}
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
