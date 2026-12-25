import { forwardRef, useId, useImperativeHandle, useRef, useState } from 'react';
import { AiBorderBeam, Button, Kbd, Spinner, Textarea } from '@swhi/system-ui';
import { ArrowUp, RotateCcw } from '@swhi/system-ui/icons';
import { ErrorNotice } from '../../components/ErrorNotice';

const COPY = {
  create: {
    id: 'factory-requirement',
    label: '需求描述',
    placeholder: '描述你想创建的应用功能、界面风格或数据保存方式…\n例如：创建一个 20 关卡的横版闯关游戏，支持关卡选择、金币收集与进度本地保存。',
    action: '开始生成应用',
    error: '创建请求未完成',
    min: 1,
    max: 4000,
    rows: 5,
  },
  refine: {
    id: 'factory-feedback',
    label: '修改需求',
    placeholder: '描述要新增的功能、修复的问题或界面调整细节…',
    action: '提交迭代修改',
    error: '修改请求未完成',
    min: 5,
    max: 2000,
    rows: 3,
  },
} as const;

export interface RequirementComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void | Promise<void>;
  submitting: boolean;
  error: unknown | null;
  mode?: keyof typeof COPY;
  submitDisabled?: boolean;
}

export const RequirementComposer = forwardRef<HTMLTextAreaElement, RequirementComposerProps>(
  function RequirementComposer(
    {
      value,
      onChange,
      onSubmit,
      submitting,
      error,
      mode = 'create',
      submitDisabled = false,
    },
    ref
  ) {
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    useImperativeHandle(ref, () => textareaRef.current as HTMLTextAreaElement, []);
    const localErrorId = useId();
    const [invalid, setInvalid] = useState(false);
    const copy = COPY[mode];
    const trimmedLength = value.trim().length;
    const tooShort = trimmedLength > 0 && trimmedLength < copy.min;
    const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform);

    const submit = async () => {
      if (submitting || submitDisabled) return;
      if (trimmedLength < copy.min) {
        setInvalid(true);
        textareaRef.current?.focus();
        return;
      }
      setInvalid(false);
      await onSubmit();
    };

    return (
      <div className="space-y-2.5">
        <form
          className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-card transition-[border-color,box-shadow] focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-ring/20"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <AiBorderBeam active={submitting} preset="composer" testId="factory-composer-beam" />
          <label htmlFor={copy.id} className="sr-only">
            {copy.label}
          </label>
          <div className="p-3.5 pb-2">
            <Textarea
              ref={textareaRef}
              id={copy.id}
              name={mode === 'create' ? 'requirement' : 'feedback'}
              rows={copy.rows}
              value={value}
              onChange={(event) => {
                onChange(event.target.value);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (
                  (event.metaKey || event.ctrlKey) &&
                  event.key === 'Enter' &&
                  !event.nativeEvent.isComposing &&
                  event.keyCode !== 229
                ) {
                  event.preventDefault();
                  void submit();
                }
              }}
              placeholder={copy.placeholder}
              maxLength={copy.max}
              disabled={submitting}
              aria-invalid={invalid || Boolean(error)}
              aria-describedby={invalid ? localErrorId : undefined}
              className="max-h-60 resize-none border-0 bg-transparent p-1 text-body leading-relaxed shadow-none focus-visible:ring-0"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-surface-secondary/45 px-3.5 py-2.5">
            <div className="flex flex-wrap items-center gap-2 text-supporting text-muted-foreground">
              {tooShort ? (
                <span className="text-warning">还需至少 {copy.min - trimmedLength} 个字</span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Kbd>{isMac ? '⌘' : 'Ctrl'}</Kbd>
                  <Kbd>Enter</Kbd>
                  <span>快捷提交</span>
                </span>
              )}
              {trimmedLength > 0 && (
                <span className="tabular-nums text-caption text-muted-foreground/80">
                  · {value.length} / {copy.max} 字
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {trimmedLength > 0 && !submitting && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-muted-foreground"
                  onClick={() => {
                    onChange('');
                    setInvalid(false);
                    textareaRef.current?.focus();
                  }}
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  清空
                </Button>
              )}
              <Button
                type="submit"
                disabled={submitting || submitDisabled || trimmedLength === 0}
                className="rounded-xl px-4"
              >
                {submitting ? <Spinner aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
                {submitting ? '正在提交…' : copy.action}
              </Button>
            </div>
          </div>
        </form>

        {invalid && (
          <p id={localErrorId} role="alert" className="text-control text-danger">
            {mode === 'create' ? '请描述要创建的应用。' : `请至少输入 ${copy.min} 个字。`}
          </p>
        )}
        {error != null && (
          <ErrorNotice
            title={copy.error}
            error={error}
            onRetry={submitting || submitDisabled ? undefined : () => void submit()}
            retryLabel="重试提交"
          />
        )}
      </div>
    );
  }
);
