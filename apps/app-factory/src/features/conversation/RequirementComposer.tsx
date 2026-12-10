import { useRef, useState } from 'react';
import { Button, Spinner, Textarea } from '@swhi/system-ui';
import { Sparkles } from '@swhi/system-ui/icons';
import { ErrorNotice } from '../../components/ErrorNotice';

/**
 * Verbatim public acceptance requirement (docs/app-factory/acceptance.md §1).
 * Kept as a one-click prefill so the real scenario is reproducible.
 */
export const CALCULATOR_REQUIREMENT =
  '帮我创建一个系统原生的科学计算器 App。支持基本四则运算、括号、运算优先级、百分比、科学计算、角度与弧度切换、键盘输入、计算历史、结果复制和历史记录清理。界面简洁，符合当前 SWHI-SYSTEM 的整体设计语言，适应不同窗口大小，并自动跟随系统主题和字体设置。完成开发与测试后，交付可直接从系统 Launchpad 启动的独立应用。';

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

  const applyCalculatorRequirement = () => {
    onChange(CALCULATOR_REQUIREMENT);
    setLocalError(null);
    requestAnimationFrame(() => textareaRef.current?.focus());
  };

  return (
    <section aria-labelledby="factory-requirement-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="factory-requirement-heading" className="text-section-title font-semibold">
          创建应用
        </h2>
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={applyCalculatorRequirement}
          disabled={submitting}
        >
          <Sparkles aria-hidden="true" />
          填入计算器需求
        </Button>
      </div>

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
          placeholder="例如：创建一个系统原生的科学计算器，支持四则运算、科学函数、角度切换和计算历史…"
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
