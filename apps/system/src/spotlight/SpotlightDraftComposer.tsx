import React from 'react';
import { AppIcon, Button } from '@swhi/system-ui';
import { AlertTriangle, ArrowLeft, Send } from '@swhi/system-ui/icons';
import type { InputSessionLiveStatus, SpotlightInputSession } from './spotlight-model';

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
 * Inline command input composer for `mode: 'draft'` Spotlight commands (both dynamic
 * `instance` commands and cold-start `manifest` commands).
 * Preserves the locked target and structured parameters captured on entry, surfaces live
 * context/target drift warnings without silently retargeting, and displays explicit feedback.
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
  const hasLockedParams = Boolean(
    session.lockedParams && Object.keys(session.lockedParams).length > 0
  );
  const trimmedEmpty = required && !hasLockedParams && draftText.trim().length === 0;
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

        {hasLockedParams && session.lockedParams && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-caption text-muted-foreground">结构化参数：</span>
            {Object.entries(session.lockedParams).map(([key, value]) => (
              <span
                key={key}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary/70 px-2.5 py-0.5 text-caption text-foreground"
              >
                <span className="text-muted-foreground">{key}:</span>
                <span className="font-medium">{String(value)}</span>
              </span>
            ))}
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
              {submitting ? '唤醒并校验中…' : submitLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
