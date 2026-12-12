import { forwardRef, useId, useImperativeHandle, useRef, useState } from 'react';
import { Button, Spinner, Textarea } from '@swhi/system-ui';
import { ArrowUp } from '@swhi/system-ui/icons';
import { ErrorNotice } from '../../components/ErrorNotice';

const COPY = {
  create: {
    id: 'factory-requirement',
    label: '需求描述',
    placeholder: '例如，帮我创建一个工程物资管理工具，记录库存和出入库。',
    action: '创建应用',
    error: '创建请求未完成',
    min: 1,
    max: 4000,
  },
  refine: {
    id: 'factory-feedback',
    label: '修改需求',
    placeholder: '描述要补充或调整的功能…',
    action: '提交修改',
    error: '修改请求未完成',
    min: 5,
    max: 2000,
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
    const shortcutLabel =
      typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform)
        ? '⌘ + Enter 提交'
        : 'Ctrl + Enter 提交';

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
      <div className="space-y-2">
        <form
          className="space-y-3 rounded-xl border border-border bg-card p-3 focus-within:border-ring"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label htmlFor={copy.id} className="sr-only">{copy.label}</label>
          <Textarea
            ref={textareaRef}
            id={copy.id}
            name={mode === 'create' ? 'requirement' : 'feedback'}
            rows={3}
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
            className="max-h-48"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-supporting text-muted-foreground">
              {tooShort
                ? `还需至少 ${copy.min - trimmedLength} 个字`
                : shortcutLabel}
            </span>
            <div className="flex items-center gap-3">
              {value.length >= copy.max * 0.9 && (
                <span className="text-supporting tabular-nums text-muted-foreground">
                  {value.length} / {copy.max}
                </span>
              )}
              <Button
                type="submit"
                disabled={submitting || submitDisabled || trimmedLength === 0}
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
