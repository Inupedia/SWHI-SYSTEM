import { useEffect, useState, type FormEvent } from 'react';
import {
  FACTORY_BUDGET_PRESETS,
  SaveBudgetSettingsSchema,
  type BudgetExceededAction,
  type BudgetSettingsResponse,
} from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  DialogFooter,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  Input,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@swhi/system-ui';
import { AlertTriangle, CheckCircle2, Gauge } from '@swhi/system-ui/icons';
import {
  describeFactoryError,
  fetchBudgetSettings,
  isAbortError,
  saveBudgetSettings,
} from '../../api';
import { ErrorNotice } from '../../components/ErrorNotice';
import { StatusPill } from '../../components/StatusPill';
import { formatDateTime } from '../creations/status';

type PresetKey = keyof typeof FACTORY_BUDGET_PRESETS;
const PRESET_ORDER: readonly PresetKey[] = ['light', 'standard', 'complex', 'unlimited'];

export function BudgetSettingsPanel({ onClose: _onClose }: { onClose?: () => void }) {
  const [data, setData] = useState<BudgetSettingsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [maxModelCalls, setMaxModelCalls] = useState('150');
  const [maxTokens, setMaxTokens] = useState('4000000');
  const [softTokens, setSoftTokens] = useState('2500000');
  const [deadlineMinutes, setDeadlineMinutes] = useState('30');
  const [onBudgetExceeded, setOnBudgetExceeded] = useState<BudgetExceededAction>('pause_for_approval');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<unknown>(null);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    void fetchBudgetSettings(controller.signal)
      .then((res) => {
        if (controller.signal.aborted) return;
        setData(res);
        setMaxModelCalls(String(res.policy.maxModelCalls));
        setMaxTokens(String(res.policy.maxTokens));
        setSoftTokens(String(res.policy.softTokens));
        setDeadlineMinutes(String(res.policy.deadlineMinutes));
        setOnBudgetExceeded(res.policy.onBudgetExceeded);
      })
      .catch((caught) => {
        if (!controller.signal.aborted && !isAbortError(caught)) setLoadError(caught);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadTick]);

  const applyPreset = (key: PresetKey) => {
    const preset = FACTORY_BUDGET_PRESETS[key];
    setMaxModelCalls(String(preset.maxModelCalls));
    setMaxTokens(String(preset.maxTokens));
    setSoftTokens(String(preset.softTokens));
    setDeadlineMinutes(String(preset.deadlineMinutes));
    setValidationError(null);
    setSaveError(null);
    setSavedNotice(false);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setValidationError(null);
    setSaveError(null);
    setSavedNotice(false);

    const parsed = SaveBudgetSettingsSchema.safeParse({
      maxModelCalls: Math.floor(Number(maxModelCalls) || 0),
      maxTokens: Math.floor(Number(maxTokens) || 0),
      softTokens: Math.floor(Number(softTokens) || 0),
      deadlineMinutes: Math.floor(Number(deadlineMinutes) || 0),
      onBudgetExceeded,
    });
    if (!parsed.success) {
      setValidationError(parsed.error.issues[0]?.message ?? '请检查预算参数是否合法。');
      return;
    }

    setSaving(true);
    try {
      const saved = await saveBudgetSettings(parsed.data);
      setData(saved);
      setSavedNotice(true);
    } catch (caught) {
      setSaveError(caught);
    } finally {
      setSaving(false);
    }
  };

  if (loading && !data) {
    return (
      <p role="status" className="flex items-center gap-2 px-6 py-6 text-control text-muted-foreground">
        <Spinner aria-hidden="true" />
        正在读取生成预算策略…
      </p>
    );
  }

  if (loadError != null && !data) {
    return (
      <div className="px-6 py-5">
        <ErrorNotice
          title="无法读取预算策略"
          error={loadError}
          onRetry={() => setReloadTick((v) => v + 1)}
        />
      </div>
    );
  }

  return (
    <form className="flex min-h-0 flex-1 flex-col overflow-hidden" onSubmit={(event) => void handleSubmit(event)}>
      <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-5 px-6 py-5">
        {savedNotice && (
        <Alert variant="success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          <AlertTitle>生成预算策略已保存</AlertTitle>
          <AlertDescription>后续新建及迭代任务将立即应用新的配额与超额处理策略。</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-secondary/40 px-3.5 py-2.5 text-supporting">
        <span className="flex items-center gap-1.5 font-medium text-foreground">
          <Gauge className="size-4 text-primary" aria-hidden="true" />
          单任务成本与时长边界
        </span>
        <div className="flex items-center gap-2">
          <StatusPill tone={data?.source === 'database' ? 'info' : 'neutral'}>
            {data?.source === 'database' ? '管理员配置生效中' : '系统默认'}
          </StatusPill>
          {data?.policy.updatedAt && (
            <span className="text-caption text-muted-foreground">
              更新于 {formatDateTime(data.policy.updatedAt)}
            </span>
          )}
        </div>
      </div>

      {/* Presets */}
      <div className="space-y-2">
        <p className="text-control font-medium text-foreground">快速预设</p>
        <div className="grid gap-2 sm:grid-cols-2">
          {PRESET_ORDER.map((key) => {
            const preset = FACTORY_BUDGET_PRESETS[key];
            const active =
              Number(maxModelCalls) === preset.maxModelCalls &&
              Number(maxTokens) === preset.maxTokens &&
              Number(deadlineMinutes) === preset.deadlineMinutes;
            return (
              <Button
                key={key}
                type="button"
                variant="outline"
                disabled={saving}
                aria-pressed={active}
                onClick={() => applyPreset(key)}
                className={[
                  'h-auto flex-col items-start justify-start gap-1 rounded-xl p-3 text-left whitespace-normal',
                  active
                    ? 'border-primary bg-accent/55 ring-1 ring-primary/25'
                    : 'border-border bg-card hover:bg-surface-secondary/70',
                ].join(' ')}
              >
                <span className="text-control font-semibold text-foreground">{preset.label}</span>
                <span className="text-caption font-normal text-muted-foreground">{preset.description}</span>
              </Button>
            );
          })}
        </div>
      </div>

      <Card className="border-border bg-surface-secondary/35 shadow-none">
        <CardContent className="p-4">
          <FieldGroup className="grid gap-3.5 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor="budget-max-calls">单任务最大模型调用次数</FieldLabel>
              <Input
                id="budget-max-calls"
                type="number"
                min={0}
                max={10000}
                disabled={saving}
                value={maxModelCalls}
                onChange={(event) => {
                  setMaxModelCalls(event.target.value);
                  setValidationError(null);
                  setSavedNotice(false);
                }}
              />
              <FieldDescription>填 0 表示不限次数（仍持续计量）。</FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="budget-max-tokens">单任务最大 Token 上限</FieldLabel>
              <Input
                id="budget-max-tokens"
                type="number"
                min={0}
                max={500000000}
                step={100000}
                disabled={saving}
                value={maxTokens}
                onChange={(event) => {
                  setMaxTokens(event.target.value);
                  setValidationError(null);
                  setSavedNotice(false);
                }}
              />
              <FieldDescription>含输入/输出与缓存 Token；0 表示不限。</FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="budget-soft-tokens">软提醒 Token 阈值</FieldLabel>
              <Input
                id="budget-soft-tokens"
                type="number"
                min={0}
                max={500000000}
                step={100000}
                disabled={saving}
                value={softTokens}
                onChange={(event) => {
                  setSoftTokens(event.target.value);
                  setValidationError(null);
                  setSavedNotice(false);
                }}
              />
              <FieldDescription>达到此阈值时在进度中提醒。</FieldDescription>
            </Field>

            <Field>
              <FieldLabel htmlFor="budget-deadline-minutes">单任务最长耗时（分钟）</FieldLabel>
              <Input
                id="budget-deadline-minutes"
                type="number"
                min={0}
                max={1440}
                disabled={saving}
                value={deadlineMinutes}
                onChange={(event) => {
                  setDeadlineMinutes(event.target.value);
                  setValidationError(null);
                  setSavedNotice(false);
                }}
              />
              <FieldDescription>超时后自动暂停并保留进度；0 表示不限时。</FieldDescription>
            </Field>

            <Field className="sm:col-span-2">
              <FieldLabel htmlFor="budget-exceeded-action">超出配额时的处理策略</FieldLabel>
              <Select
                disabled={saving}
                value={onBudgetExceeded}
                onValueChange={(value) => {
                  setOnBudgetExceeded(value as BudgetExceededAction);
                  setSavedNotice(false);
                }}
              >
                <SelectTrigger id="budget-exceeded-action" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pause_for_approval">
                    暂停任务并保留进度，等待管理员追加配额（推荐）
                  </SelectItem>
                  <SelectItem value="fail">
                    直接终止任务（严格控制成本）
                  </SelectItem>
                </SelectContent>
              </Select>
            </Field>
          </FieldGroup>

          {validationError && <FieldError className="mt-2">{validationError}</FieldError>}
        </CardContent>
      </Card>

      {saveError != null && (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle>无法保存预算策略</AlertTitle>
          <AlertDescription>{describeFactoryError(saveError)}</AlertDescription>
        </Alert>
      )}
      </ScrollArea>

      <div data-slot="dialog-footer-bar" className="shrink-0 border-t border-border/75 bg-card px-6 py-4">
        <DialogFooter>
          <Button type="submit" disabled={saving}>
            {saving && <Spinner aria-hidden="true" />}
            {saving ? '保存中…' : '保存预算策略'}
          </Button>
        </DialogFooter>
      </div>
    </form>
  );
}
