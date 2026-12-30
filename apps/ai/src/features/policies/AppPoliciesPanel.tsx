import { useEffect, useState } from 'react';
import {
  AI_BUDGET_PRESETS,
  type AiAppPolicy,
  type AiBudgetExceededAction,
} from '@swhi/system-contracts';
import {
  AppPage,
  Button,
  Field,
  FieldLabel,
  IconButton,
  Input,
  PageHeader,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  SettingsGroup,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Spinner,
  Switch,
  ToneBadge,
  notify,
} from '@swhi/system-ui';
import { ArrowUpRight, Save, SlidersHorizontal } from '@swhi/system-ui/icons';
import {
  describeAiError,
  fetchAdminAppPolicies,
  updateAdminAppPolicy,
} from '../../api';
import {
  BUDGET_EXCEEDED_LABELS,
  formatCompactTokens,
} from '../shared/ai-labels';

const LAUNCHABLE_CALLER_APPS = new Set([
  'factory.workspace',
  'system.message',
  'production.management',
  'files.workspace',
  'dev.diagnostics',
]);

type PresetKey = keyof typeof AI_BUDGET_PRESETS;

function detectMatchingPreset(policy: AiAppPolicy): PresetKey | null {
  for (const key of Object.keys(AI_BUDGET_PRESETS) as PresetKey[]) {
    const preset = AI_BUDGET_PRESETS[key];
    if (
      policy.maxModelCallsPerTask === preset.maxModelCalls &&
      policy.maxTokensPerTask === preset.maxTokens &&
      policy.deadlineMinutes === preset.deadlineMinutes
    ) {
      return key;
    }
  }
  return null;
}

function summarizePolicyQuota(policy: AiAppPolicy): string {
  const matched = detectMatchingPreset(policy);
  const presetPrefix = matched ? `${AI_BUDGET_PRESETS[matched].label} · ` : '';
  const callsPart =
    policy.maxModelCallsPerTask > 0
      ? `单次 ${policy.maxModelCallsPerTask} 轮请求`
      : '请求次数不限';
  const tokensPart =
    policy.maxTokensPerTask > 0
      ? `单次 ${formatCompactTokens(policy.maxTokensPerTask)} Tokens`
      : '单次 Token 不限';
  const dailyPart =
    policy.dailyTokenLimit > 0
      ? `日限 ${formatCompactTokens(policy.dailyTokenLimit)}`
      : null;
  return [
    `${presetPrefix}${callsPart}`,
    tokensPart,
    dailyPart,
    BUDGET_EXCEEDED_LABELS[policy.onBudgetExceeded],
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface AppPoliciesPanelProps {
  canOpenApps?: boolean;
  onOpenApp?: (appId: string) => void;
  onUpdated: () => void;
}

export function AppPoliciesPanel({
  canOpenApps = false,
  onOpenApp,
  onUpdated,
}: AppPoliciesPanelProps) {
  const [policies, setPolicies] = useState<AiAppPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<AiAppPolicy | null>(null);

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

  const persistPolicy = async (policy: AiAppPolicy, closeDrawerOnDone = false) => {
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
      if (closeDrawerOnDone) {
        setEditingDraft(null);
        notify.success(`已保存「${saved.label}」准入与配额策略`);
      } else {
        notify.success(`已${saved.enabled ? '开启' : '关闭'}「${saved.label}」AI 准入`);
      }
      onUpdated();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSavingId(null);
    }
  };

  const applyPresetToDraft = (presetKey: PresetKey) => {
    if (!editingDraft) return;
    const preset = AI_BUDGET_PRESETS[presetKey];
    setEditingDraft({
      ...editingDraft,
      maxModelCallsPerTask: preset.maxModelCalls,
      maxTokensPerTask: preset.maxTokens,
      softTokensPerTask: preset.softTokens,
      deadlineMinutes: preset.deadlineMinutes,
    });
  };

  const activePreset = editingDraft ? detectMatchingPreset(editingDraft) : null;

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title="应用准入与配额"
        description="按消费方应用精细控制 AI 调用准入与单任务硬预算。开关即时生效，配额明细按需展开配置。"
      />

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-supporting text-muted-foreground">
          <Spinner className="size-4" aria-hidden="true" />
          <span>正在加载应用准入策略…</span>
        </div>
      ) : (
        <SettingsGroup
          title="系统入口与业务应用准入矩阵"
          description="默认出厂仅开启「应用工厂」，管理员可按部署节奏逐步开放全局搜索、即时通讯与业务应用。"
        >
          {policies.map((p) => {
            const isSaving = savingId === p.appId;
            const isLaunchable = canOpenApps && Boolean(onOpenApp) && LAUNCHABLE_CALLER_APPS.has(p.appId);
            return (
              <div
                key={p.appId}
                data-testid={`ai-policy-card-${p.appId}`}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
              >
                <div className="min-w-0 flex-[1_1_18rem] space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-control font-semibold text-foreground">
                      {p.label}
                    </span>
                    <ToneBadge tone={p.enabled ? 'success' : 'neutral'}>
                      {p.enabled ? '已开启准入' : '未开启'}
                    </ToneBadge>
                  </div>
                  {p.description ? (
                    <p className="text-supporting text-muted-foreground">{p.description}</p>
                  ) : null}
                  <p className="tabular text-caption text-muted-foreground">
                    {summarizePolicyQuota(p)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isLaunchable ? (
                    <IconButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={`打开 ${p.label}`}
                      tooltip={`前往 ${p.label}`}
                      onClick={() => onOpenApp?.(p.appId)}
                    >
                      <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden="true" />
                    </IconButton>
                  ) : null}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid={`ai-policy-edit-${p.appId}`}
                    onClick={() => setEditingDraft({ ...p })}
                  >
                    <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                    配额设置
                  </Button>

                  <Switch
                    data-testid={`ai-policy-switch-${p.appId}`}
                    checked={p.enabled}
                    disabled={isSaving}
                    aria-label={`切换 ${p.label} AI 准入`}
                    onCheckedChange={(checked) =>
                      void persistPolicy({ ...p, enabled: checked }, false)
                    }
                  />
                </div>
              </div>
            );
          })}
        </SettingsGroup>
      )}

      <Sheet
        open={Boolean(editingDraft)}
        onOpenChange={(open) => {
          if (!open) setEditingDraft(null);
        }}
      >
        <SheetContent
          side="right"
          data-testid="ai-policy-editor-sheet"
          className="w-full gap-0 p-0 sm:max-w-lg"
        >
          {editingDraft ? (
            <>
              <SheetHeader className="border-b border-border/80 px-5 py-4">
                <SheetTitle>{editingDraft.label} · 预算与配额</SheetTitle>
                <SheetDescription>
                  {editingDraft.description || '设置该应用单次任务请求上限、Token 熔断阈值与超时保护。'}
                </SheetDescription>
              </SheetHeader>

              <ScrollArea className="min-h-0 flex-1">
                <div className="@container/sheet space-y-5 px-5 py-4 pr-6">
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/25 px-3.5 py-2.5">
                    <div>
                      <div className="text-control font-medium text-foreground">允许调用 AI 底座</div>
                      <div className="text-caption text-muted-foreground">
                        关闭后该应用发起的模型或租约请求将被网关立即拒绝
                      </div>
                    </div>
                    <Switch
                      checked={editingDraft.enabled}
                      aria-label={`允许 ${editingDraft.label} 调用 AI`}
                      onCheckedChange={(checked) =>
                        setEditingDraft({ ...editingDraft, enabled: checked })
                      }
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="text-control font-medium text-foreground">预算档位预设</div>
                    <div className="grid grid-cols-1 gap-2 @lg/sheet:grid-cols-2">
                      {(Object.keys(AI_BUDGET_PRESETS) as PresetKey[]).map((key) => {
                        const preset = AI_BUDGET_PRESETS[key];
                        const isSelected = activePreset === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            data-ui-surface="custom-trigger"
                            onClick={() => applyPresetToDraft(key)}
                            className={`flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors ${
                              isSelected
                                ? 'border-primary bg-primary/[0.06] text-foreground'
                                : 'border-border/85 bg-card hover:bg-muted/50'
                            }`}
                          >
                            <span className="text-control font-semibold text-foreground">
                              {preset.label}
                            </span>
                            <span className="text-caption text-muted-foreground">
                              {preset.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <Separator />

                  <div className="grid grid-cols-1 gap-4 @lg/sheet:grid-cols-2">
                    <Field>
                      <FieldLabel>单任务调用上限（0 为不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(editingDraft.maxModelCallsPerTask)}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            maxModelCallsPerTask: Math.max(
                              0,
                              Number.parseInt(e.target.value || '0', 10) || 0
                            ),
                          })
                        }
                      />
                    </Field>

                    <Field>
                      <FieldLabel>单任务限时（分钟，0 为不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(editingDraft.deadlineMinutes)}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            deadlineMinutes: Math.max(
                              0,
                              Number.parseInt(e.target.value || '0', 10) || 0
                            ),
                          })
                        }
                      />
                    </Field>

                    <Field>
                      <FieldLabel>单任务 Token 上限（0 为不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(editingDraft.maxTokensPerTask)}
                        onChange={(e) => {
                          const nextMax = Math.max(
                            0,
                            Number.parseInt(e.target.value || '0', 10) || 0
                          );
                          const nextSoft =
                            nextMax > 0 && editingDraft.softTokensPerTask >= nextMax
                              ? Math.floor(nextMax * 0.8)
                              : editingDraft.softTokensPerTask;
                          setEditingDraft({
                            ...editingDraft,
                            maxTokensPerTask: nextMax,
                            softTokensPerTask: nextSoft,
                          });
                        }}
                      />
                    </Field>

                    <Field>
                      <FieldLabel>日累计 Token 上限（0 为不限）</FieldLabel>
                      <Input
                        type="number"
                        min={0}
                        className="tabular"
                        value={String(editingDraft.dailyTokenLimit)}
                        onChange={(e) =>
                          setEditingDraft({
                            ...editingDraft,
                            dailyTokenLimit: Math.max(
                              0,
                              Number.parseInt(e.target.value || '0', 10) || 0
                            ),
                          })
                        }
                      />
                    </Field>
                  </div>

                  <Field>
                    <FieldLabel>预算触顶策略</FieldLabel>
                    <Select
                      value={editingDraft.onBudgetExceeded}
                      onValueChange={(v) =>
                        setEditingDraft({
                          ...editingDraft,
                          onBudgetExceeded: v as AiBudgetExceededAction,
                        })
                      }
                    >
                      <SelectTrigger aria-label="预算触顶策略">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="pause_for_approval">暂停等待审批续额</SelectItem>
                        <SelectItem value="fail">立即熔断终止</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>
              </ScrollArea>

              <SheetFooter className="shrink-0 flex-row items-center justify-end gap-2 border-t border-border/80 px-5 py-3.5">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={savingId === editingDraft.appId}
                  onClick={() => setEditingDraft(null)}
                >
                  取消
                </Button>
                <Button
                  type="button"
                  size="sm"
                  data-testid="ai-save-policy-sheet-btn"
                  disabled={savingId === editingDraft.appId}
                  onClick={() => void persistPolicy(editingDraft, true)}
                >
                  {savingId === editingDraft.appId ? (
                    <Spinner className="size-3.5" aria-hidden="true" />
                  ) : (
                    <Save className="size-3.5" aria-hidden="true" />
                  )}
                  保存配额策略
                </Button>
              </SheetFooter>
            </>
          ) : null}
        </SheetContent>
      </Sheet>
    </AppPage>
  );
}
