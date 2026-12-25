import React, { memo } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  Clock,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { cn } from '../lib/cn';
import { AiBorderBeam } from '../magicui/border-beam';
import { Button, IconButton, type IconButtonProps } from '../ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '../ui/collapsible';
import { ToneBadge, type Tone } from '../ui/tone-badge';
import { AiCodeBlock } from './markdown-and-code';

export type AiMessageRole = 'user' | 'assistant';

export interface AiMessageProps extends React.HTMLAttributes<HTMLElement> {
  from: AiMessageRole;
}

/**
 * Adapted from Vercel shadcn AI Elements `<Message />` (Apache-2.0):
 * - User turns (`from="user"`) align right as crisp compact capsules.
 * - Assistant turns (`from="assistant"`) sit on an open, document-grade column
 *   with room for `<AiReasoning>`, `<AiTool>`, GFM Markdown, and `<AiMessageActions>`.
 */
export const AiMessage = memo(function AiMessage({
  from,
  className,
  children,
  ...props
}: AiMessageProps) {
  return (
    <article
      data-ai-role={from}
      className={cn(
        'group/ai-msg flex w-full gap-3',
        from === 'user' ? 'is-user ml-auto justify-end' : 'is-assistant items-start',
        className
      )}
      {...props}
    >
      {children}
    </article>
  );
});

export interface AiAssistantAvatarProps extends React.HTMLAttributes<HTMLDivElement> {
  streaming?: boolean;
  icon?: React.ReactNode;
}

export const AiAssistantAvatar = memo(function AiAssistantAvatar({
  streaming = false,
  icon,
  className,
  ...props
}: AiAssistantAvatarProps) {
  return (
    <div
      className={cn(
        'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary ring-1 ring-primary/20 transition-colors',
        streaming && 'bg-primary/18 ring-primary/40',
        className
      )}
      {...props}
    >
      {icon ?? <Bot className="size-4" aria-hidden="true" />}
    </div>
  );
});

export interface AiMessageHeaderProps extends React.HTMLAttributes<HTMLDivElement> {
  name: string;
  badge?: string | null;
  timestamp?: string | null;
}

export const AiMessageHeader = memo(function AiMessageHeader({
  name,
  badge,
  timestamp,
  className,
  children,
  ...props
}: AiMessageHeaderProps) {
  return (
    <div
      className={cn('flex flex-wrap items-center gap-2 text-supporting', className)}
      {...props}
    >
      <span className="font-semibold text-foreground">{name}</span>
      {badge ? <ToneBadge tone="brand">{badge}</ToneBadge> : null}
      {timestamp ? (
        <time className="text-caption text-muted-foreground tabular">{timestamp}</time>
      ) : null}
      {children}
    </div>
  );
});

export interface AiMessageContentProps extends React.HTMLAttributes<HTMLDivElement> {
  from?: AiMessageRole;
}

export const AiMessageContent = memo(function AiMessageContent({
  from = 'assistant',
  className,
  children,
  ...props
}: AiMessageContentProps) {
  return (
    <div
      className={cn(
        'flex min-w-0 flex-col gap-2',
        from === 'user'
          ? 'ml-auto max-w-[min(82%,600px)] rounded-xl bg-primary/12 px-4 py-2.5 text-body leading-relaxed text-foreground dark:bg-primary/22'
          : 'w-full max-w-[780px] text-foreground',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
});

export type AiMessageActionsProps = React.HTMLAttributes<HTMLDivElement>;

export const AiMessageActions = memo(function AiMessageActions({
  className,
  children,
  ...props
}: AiMessageActionsProps) {
  return (
    <div
      className={cn(
        'mt-0.5 flex flex-wrap items-center gap-1 text-muted-foreground',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
});

export interface AiMessageActionProps extends Omit<IconButtonProps, 'size'> {
  label: string;
}

export const AiMessageAction = memo(function AiMessageAction({
  label,
  tooltip,
  variant = 'ghost',
  className,
  children,
  ...props
}: AiMessageActionProps) {
  return (
    <IconButton
      type="button"
      size="xs"
      variant={variant}
      aria-label={label}
      tooltip={tooltip ?? label}
      className={cn('text-muted-foreground hover:text-foreground', className)}
      {...props}
    >
      {children}
    </IconButton>
  );
});

export type AiToolState = 'running' | 'approval-requested' | 'completed' | 'error';

const TOOL_STATUS_META: Record<
  AiToolState,
  { label: string; tone: Tone; icon: React.ReactNode }
> = {
  running: {
    label: '执行中',
    tone: 'info',
    icon: <Clock className="size-3.5 animate-pulse" aria-hidden="true" />,
  },
  'approval-requested': {
    label: '待确认',
    tone: 'warning',
    icon: <Clock className="size-3.5" aria-hidden="true" />,
  },
  completed: {
    label: '已完成',
    tone: 'success',
    icon: <CheckCircle2 className="size-3.5" aria-hidden="true" />,
  },
  error: {
    label: '失败',
    tone: 'danger',
    icon: <XCircle className="size-3.5" aria-hidden="true" />,
  },
};

export interface AiToolProps extends React.ComponentPropsWithoutRef<typeof Collapsible> {
  title: string;
  state?: AiToolState;
  subtitle?: string;
}

/**
 * Adapted from Vercel shadcn AI Elements `<Tool />` (Apache-2.0):
 * Displays agentic tool calls, structured parameters, and outputs inside chat turns.
 */
export const AiTool = memo(function AiTool({
  title,
  state = 'completed',
  subtitle,
  defaultOpen = false,
  className,
  children,
  ...props
}: AiToolProps) {
  const meta = TOOL_STATUS_META[state];
  const hasDetails = Boolean(children);

  return (
    <Collapsible
      defaultOpen={defaultOpen}
      data-testid="ai-tool-card"
      className={cn(
        'group/ai-tool relative w-full overflow-hidden rounded-lg border border-border/80 bg-muted/25',
        className
      )}
      {...props}
    >
      <AiBorderBeam active={state === 'running'} preset="card" testId="ai-tool-beam" />
      <CollapsibleTrigger
        type="button"
        data-ui-surface="custom-trigger"
        disabled={!hasDetails}
        className={cn(
          'flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors',
          hasDetails && 'hover:bg-muted/50'
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <Wrench className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div className="min-w-0">
            <div className="truncate text-control font-medium text-foreground">{title}</div>
            {subtitle ? (
              <div className="truncate text-caption text-muted-foreground">{subtitle}</div>
            ) : null}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <ToneBadge tone={meta.tone}>
            <span className="inline-flex items-center gap-1">
              {meta.icon}
              <span>{meta.label}</span>
            </span>
          </ToneBadge>
          {hasDetails ? (
            <ChevronDown
              className="size-4 text-muted-foreground transition-transform duration-150 group-data-[state=open]/ai-tool:rotate-180"
              aria-hidden="true"
            />
          ) : null}
        </div>
      </CollapsibleTrigger>
      {hasDetails ? (
        <CollapsibleContent className="border-t border-border/75 px-3.5 py-2.5">
          {children}
        </CollapsibleContent>
      ) : null}
    </Collapsible>
  );
});

export function AiToolSection({
  label,
  code,
  language = 'json',
}: {
  label: string;
  code: string;
  language?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="text-caption font-medium text-muted-foreground">{label}</div>
      <AiCodeBlock code={code} language={language} className="my-0" />
    </div>
  );
}

export interface AiSuggestionsProps extends React.HTMLAttributes<HTMLDivElement> {
  children: React.ReactNode;
}

export const AiSuggestions = memo(function AiSuggestions({
  className,
  children,
  ...props
}: AiSuggestionsProps) {
  return (
    <div
      data-testid="ai-suggestions"
      className={cn('flex flex-wrap items-center justify-center gap-2', className)}
      {...props}
    >
      {children}
    </div>
  );
});

export interface AiSuggestionProps {
  suggestion: string;
  label?: string;
  onSelect: (suggestion: string) => void;
  disabled?: boolean;
  className?: string;
}

export const AiSuggestion = memo(function AiSuggestion({
  suggestion,
  label,
  onSelect,
  disabled,
  className,
}: AiSuggestionProps) {
  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      disabled={disabled}
      onClick={() => onSelect(suggestion)}
      className={cn(
        'gap-1.5 rounded-full bg-card px-3.5 text-control font-normal text-foreground shadow-soft hover:border-primary/45 hover:bg-primary/6',
        className
      )}
    >
      <Sparkles className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span className="truncate">{label ?? suggestion}</span>
    </Button>
  );
});
