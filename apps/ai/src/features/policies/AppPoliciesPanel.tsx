import { useEffect, useState } from 'react';
import {
  AI_BUDGET_PRESETS,
  type AiAppPolicy,
  type AiBudgetExceededAction,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  Card,
  CardContent,
  Field,
  FieldLabel,
  Input,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Switch,
  ToneBadge,
  notify,
} from '@swhi/system-ui';
import { Save } from '@swhi/system-ui/icons';
import {
  describeAiError,
  fetchAdminAppPolicies,
  updateAdminAppPolicy,
} from '../../api';

export interface AppPoliciesPanelProps {
  onUpdated: () => void;
}

export function AppPoliciesPanel({ onUpdated }: AppPoliciesPanelProps) {
  const [policies, setPolicies] = useState<AiAppPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchAdminAppPolicies()
      .then((items) => {
        if (!cancelled) setPolicies(items);
      })
      .catch((err) => {
        if (!cancelled) notify.error(describeAiError(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const patchLocal = (appId: string, patch: Partial<AiAppPolicy>) => {
    setPolicies((prev) =>
      prev.map((item) => (item.appId === appId ? { ...item, ...patch } : item))
    );
  };

  const handleSave = async (policy: AiAppPolicy) => {
    setSavingId(policy.appId);
    const safeSoftTokens =
      policy.maxTokensPerTask > 0 && policy.softTokensPerTask >= policy.maxTokensPerTask
        ? Math.floor(policy.maxTokensPerTask * 0.8)
        : policy.softTokensPerTask;
    try {
      const saved = await updateAdminAppPolicy(policy.appId, {
        enabled: policy.enabled,
        allowedRoles: policy.allowedRoles,
        maxModelCallsPerTask: policy.maxModelCallsPerTask,
        maxTokensPerTask: policy.maxTokensPerTask,
        softTokensPerTask: safeSoftTokens,
        dailyTokenLimit: policy.dailyTokenLimit,
        deadlineMinutes: policy.deadlineMinutes,
        onBudgetExceeded: policy.onBudgetExceeded,
      });
      setPolicies((prev) => prev.map((p) => (p.appId === saved.appId ? saved : p)));
      notify.success(`已保存「${saved.label}」准入与配额策略`);
      onUpdated();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSavingId(null);
    }
  };

  const applyPreset = (appId: string, presetKey: keyof typeof AI_BUDGET_PRESETS) => {
    const preset = AI_BUDGET_PRESETS[presetKey];
    patchLocal(appId, {
      maxModelCallsPerTask: preset.maxModelCalls,
      maxTokensPerTask: preset.maxTokens,
      softTokensPerTask: preset.softTokens,
      deadlineMinutes: preset.deadlineMinutes,
    });
  };

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="应用准入与配额"
        description="统一管理哪些系统与应用允许接入 AI 底座。默认仅开启「应用工厂」，后续按需打开 Spotlight、即时通讯或各业务系统开关。"
      />

      {loading ? (
        <div className="flex items-center gap-2 p-6 text-supporting text-muted-foreground">
          <Spinner className="size-4" aria-hidden="true" />
          正在加载应用策略…
        </div>
      ) : (
        <div className="space-y-4">
          {policies.map((p) => {
            const isSaving = savingId === p.appId;
            return (
              <Card
                key={p.appId}
                data-testid={`ai-policy-card-${p.appId}`}
                className="border-border/85 bg-card shadow-soft"
              >
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-section-title font-semibold text-foreground">
                          {p.label}
                        </h3>
                        <ToneBadge tone="neutral">{p.appId}</ToneBadge>
                        <ToneBadge tone={p.enabled ? 'success' : 'neutral'}>
                          {p.enabled ? '已开启准入' : '未开启'}
                        </ToneBadge>
                      </div>
                      <p className="text-supporting text-muted-foreground">{p.description}</p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-control font-medium">允许调用 AI</span>
                      <Switch
                        data-testid={`ai-policy-switch-${p.appId}`}
                        checked={p.enabled}
                        aria-label={`切换 ${p.label} AI 准入`}
                        onCheckedChange={(checked) => patchLocal(p.appId, { enabled: checked })}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <Field>
                      <FieldLabel>单任务调用上限（0 不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(p.maxModelCallsPerTask)}
                        onChange={(e) =>
                          patchLocal(p.appId, {
                            maxModelCallsPerTask: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0),
                          })
                        }
                      />
                    </Field>

                    <Field>
                      <FieldLabel>单任务 Token 上限（0 不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(p.maxTokensPerTask)}
                        onChange={(e) => {
                          const nextMax = Math.max(
                            0,
                            Number.parseInt(e.target.value || '0', 10) || 0
                          );
                          const nextSoft =
                            nextMax > 0 && p.softTokensPerTask >= nextMax
                              ? Math.floor(nextMax * 0.8)
                              : p.softTokensPerTask;
                          patchLocal(p.appId, {
                            maxTokensPerTask: nextMax,
                            softTokensPerTask: nextSoft,
                          });
                        }}
                      />
                    </Field>

                    <Field>
                      <FieldLabel>日累计 Token 上限（0 不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(p.dailyTokenLimit)}
                        onChange={(e) =>
                          patchLocal(p.appId, {
                            dailyTokenLimit: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0),
                          })
                        }
                      />
                    </Field>

                    <Field>
                      <FieldLabel>单任务限时（分钟，0 不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(p.deadlineMinutes)}
                        onChange={(e) =>
                          patchLocal(p.appId, {
                            deadlineMinutes: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0),
                          })
                        }
                      />
                    </Field>

                    <Field>
                      <FieldLabel>预算触顶策略</FieldLabel>
                      <Select
                        value={p.onBudgetExceeded}
                        onValueChange={(v) =>
                          patchLocal(p.appId, {
                            onBudgetExceeded: v as AiBudgetExceededAction,
                          })
                        }
                      >
                        <SelectTrigger aria-label={`${p.label} 预算触顶策略`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="pause_for_approval">暂停等待审批续额</SelectItem>
                          <SelectItem value="fail">立即熔断终止</SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-caption text-muted-foreground">快捷预设：</span>
                      {(Object.keys(AI_BUDGET_PRESETS) as Array<keyof typeof AI_BUDGET_PRESETS>).map(
                        (key) => (
                          <Button
                            key={key}
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() => applyPreset(p.appId, key)}
                          >
                            {AI_BUDGET_PRESETS[key].label}
                          </Button>
                        )
                      )}
                    </div>

                    <Button
                      size="sm"
                      disabled={isSaving}
                      onClick={() => void handleSave(p)}
                    >
                      {isSaving ? (
                        <Spinner className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Save className="size-3.5" aria-hidden="true" />
                      )}
                      保存策略
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </AppPage>
  );
}
