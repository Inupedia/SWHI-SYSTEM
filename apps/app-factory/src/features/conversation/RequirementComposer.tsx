import { useRef, useState } from 'react';
import { Button, Spinner, Textarea } from '@swhi/system-ui';
import { Sparkles } from '@swhi/system-ui/icons';
import { ErrorNotice } from '../../components/ErrorNotice';

export function RequirementComposer({
  value,
  onChange,
  onSubmit,
  submitting,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void | Promise<void>;
  submitting: boolean;
  error: unknown | null;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const submit = async () => {
    if (submitting) return;
    const requirement = value.trim();
    if (requirement.length < 10) {
      setLocalError('请至少输入 10 个字，说明要创建的应用。');
      textareaRef.current?.focus();
      return;
    }
    setLocalError(null);
    await onSubmit();
  };

  return (
    <section aria-labelledby="factory-requirement-heading" className="space-y-3">
      <h2 id="factory-requirement-heading" className="text-section-title font-semibold">
        创建应用
      </h2>

      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="space-y-1">
          <label htmlFor="factory-requirement" className="text-control font-medium text-foreground">
            需求描述
          </label>
          <p id="factory-requirement-hint" className="text-supporting text-muted-foreground">
            说明应用目标、核心功能与验收方式；提交后由应用工厂完成设计、开发和验收。
          </p>
        </div>

        <Textarea
          ref={textareaRef}
          id="factory-requirement"
          name="requirement"
          rows={9}
          value={value}
          onChange={(event) => {
            onChange(event.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder="描述应用目标、常见场景、主要操作和你希望如何验收…"
          maxLength={4000}
          disabled={submitting}
          aria-invalid={Boolean(localError) || Boolean(error)}
          aria-describedby={
            localError
              ? 'factory-requirement-hint factory-requirement-error'
              : 'factory-requirement-hint'
          }
          className="min-h-44 resize-y"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-supporting tabular-nums text-muted-foreground" aria-hidden="true">
            {value.length} / 4000
          </span>
          <Button type="submit" disabled={submitting || !value.trim()}>
            {submitting ? <Spinner aria-hidden="true" /> : <Sparkles aria-hidden="true" />}
            {submitting ? '正在提交…' : '创建应用'}
          </Button>
        </div>
      </form>

      {localError && (
        <p id="factory-requirement-error" role="alert" className="text-control text-danger">
          {localError}
        </p>
      )}
      {error ? (
        <ErrorNotice
          title="创建请求未完成"
          error={error}
          onRetry={submitting ? undefined : () => void submit()}
          retryLabel="重试提交"
        />
      ) : null}
    </section>
  );
}
