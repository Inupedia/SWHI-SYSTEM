import type { ReactNode } from 'react';
import type { ModelSettingsResponse } from '@swhi/app-factory-contracts';
import {
  Button,
  Card,
  CardContent,
  DialogFooter,
  FeedbackModal,
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  Input,
  ScrollArea,
  Separator,
  Spinner,
} from '@swhi/system-ui';
import { RefreshCw, Server } from '@swhi/system-ui/icons';
import { describeFactoryError } from '../../api';
import { ApiKeyField } from './ApiKeyField';
import { ModelPickerField } from './ModelPickerField';
import { ProviderPickerGrid } from './ProviderPickerGrid';
import { VisualConnectionSection } from './VisualConnectionSection';
import { useModelConnectionForm } from './useModelConnectionForm';

export interface ConnectionFormProps {
  current: ModelSettingsResponse['settings'];
  topNotice?: ReactNode;
  saving: boolean;
  onSaving: (saving: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onSaved: (status: ModelSettingsResponse) => void;
  onCancel: () => void;
}

export function ConnectionForm({
  current,
  topNotice,
  saving,
  onSaving,
  onDirtyChange,
  onSaved,
  onCancel,
}: ConnectionFormProps) {
  const form = useModelConnectionForm({
    current,
    saving,
    onSaving,
    onDirtyChange,
    onSaved,
  });

  const errorCount = Object.values(form.fieldErrors).filter(Boolean).length;

  return (
    <form
      className="flex min-h-0 flex-1 flex-col overflow-hidden"
      aria-busy={saving}
      onSubmit={(event) => void form.handleSubmit(event)}
    >
      <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-5 px-6 py-5">
        {topNotice}
        {/* 1. Primary Provider Selection */}
          <ProviderPickerGrid
            selectedProvider={form.draft.provider}
            disabled={saving}
            onSelect={form.handleSelectProvider}
          />

          {/* 2. Primary Credentials & Live Model Discovery */}
          <Card className="border-border bg-surface-secondary/35 shadow-none">
            <CardContent className="space-y-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Server className="size-4 text-primary" aria-hidden="true" />
                  <h3 className="text-control font-semibold">主服务商凭据与模型列表</h3>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={saving || form.primaryDiscovering}
                  onClick={() => void form.fetchModels('primary')}
                >
                  {form.primaryDiscovering ? (
                    <Spinner aria-hidden="true" className="size-3.5" />
                  ) : (
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                  )}
                  {form.primaryDiscovering ? '正在拉取模型…' : '拉取服务商模型'}
                </Button>
              </div>

              <FieldGroup className="gap-3.5">
                {form.draft.provider === 'custom' ? (
                  <Field>
                    <FieldLabel htmlFor="factory-custom-base-url">兼容接口地址（HTTPS Base URL）</FieldLabel>
                    <Input
                      id="factory-custom-base-url"
                      value={form.draft.baseUrl}
                      disabled={saving}
                      spellCheck={false}
                      aria-invalid={Boolean(form.fieldErrors.baseUrl) || undefined}
                      placeholder="https://api.example.com/v1"
                      onChange={(event) => form.updatePrimaryBaseUrl(event.target.value)}
                    />
                    <FieldDescription>
                      需提供 OpenAI 兼容的 `/models` 与 `/chat/completions` 接口（不含尾随 `/chat/completions`）。
                    </FieldDescription>
                    {form.fieldErrors.baseUrl && <FieldError>{form.fieldErrors.baseUrl}</FieldError>}
                  </Field>
                ) : (
                  <p className="font-mono text-caption text-muted-foreground">
                    接口端点：{form.primaryCanonicalUrl}
                  </p>
                )}

                <ApiKeyField
                  id="factory-model-key"
                  label="API Key"
                  value={form.apiKey}
                  onChange={form.updatePrimaryApiKey}
                  canReuseSaved={form.canReusePrimaryKey}
                  savedBadgeLabel="已保存密钥 · 留空继续沿用"
                  placeholderWhenSaved="留空则沿用已保存密钥，或粘贴新密钥以覆盖"
                  placeholderWhenEmpty="粘贴该服务商的 API Key，随后点击「拉取服务商模型」"
                  showLabel="显示 API Key"
                  hideLabel="隐藏 API Key"
                  disabled={saving}
                  error={form.fieldErrors.apiKey}
                />
              </FieldGroup>

              <FeedbackModal
                open={Boolean(form.primaryDiscoverInfo)}
                resetKey={form.primaryDiscoverInfo}
                tone="success"
                title="已拉取服务商模型列表"
                message={form.primaryDiscoverInfo ?? ''}
                onDismiss={form.clearPrimaryDiscoverFeedback}
              />
              <FeedbackModal
                open={Boolean(form.primaryDiscoverError)}
                resetKey={form.primaryDiscoverError}
                tone="error"
                title="拉取服务商模型失败"
                message={form.primaryDiscoverError ?? ''}
                onDismiss={form.clearPrimaryDiscoverFeedback}
              />

              <Separator />

              <FieldGroup className="gap-3.5">
                <ModelPickerField
                  id="factory-model-id"
                  label="开发与编码模型"
                  description="用于应用设计、代码生成与自动修复。"
                  value={form.draft.model}
                  onChange={form.updateModel}
                  models={form.primaryModels}
                  prefer="dev"
                  disabled={saving}
                  error={form.fieldErrors.model}
                />

                <ModelPickerField
                  id="factory-reasoning-model-id"
                  label="推理与审查模型（可选）"
                  description="复杂应用可选用更强推理模型；留空则复用开发模型。"
                  value={form.draft.reasoningModel}
                  onChange={form.updateReasoningModel}
                  models={form.primaryModels}
                  prefer="reasoning"
                  optional
                  disabled={saving}
                  error={form.fieldErrors.reasoningModel}
                />
              </FieldGroup>
            </CardContent>
          </Card>

          {/* 3. Visual Verification Model */}
          <VisualConnectionSection
            draft={form.draft}
            visualCanonicalUrl={form.visualCanonicalUrl}
            visualApiKey={form.visualApiKey}
            canReuseVisualKey={form.canReuseVisualKey}
            needsVisionWarning={form.needsVisionWarning}
            activeVisualModels={form.activeVisualModels}
            visualDiscovering={form.visualDiscovering}
            visualDiscoverInfo={form.visualDiscoverInfo}
            visualDiscoverError={form.visualDiscoverError}
            onDismissVisualDiscoverFeedback={form.clearVisualDiscoverFeedback}
            fieldErrors={form.fieldErrors}
            saving={saving}
            onToggleSeparateVisual={form.toggleSeparateVisual}
            onEnableRecommendedVisual={form.enableRecommendedVisualProvider}
            onSelectVisualProvider={form.handleSelectVisualProvider}
            onChangeVisualBaseUrl={form.updateVisualBaseUrl}
            onChangeVisualApiKey={form.updateVisualApiKey}
          onChangeVisualModel={form.updateVisualModel}
          onDiscoverVisualModels={() => void form.fetchModels('visual')}
        />

        <FeedbackModal
          open={form.submitError != null}
          resetKey={form.submitError}
          tone="error"
          title="模型连通性验证未通过"
          message={form.submitError != null ? describeFactoryError(form.submitError) : ''}
        />
      </ScrollArea>

      <div
        data-slot="dialog-footer-bar"
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/75 bg-card px-6 py-4"
      >
        <div className="min-w-0 flex-1">
          {saving ? (
            <p role="status" className="flex items-center gap-2 text-supporting text-muted-foreground">
              <Spinner aria-hidden="true" className="size-3.5 shrink-0" />
              正在测试模型连通性…
            </p>
          ) : errorCount > 0 ? (
            <p role="alert" className="text-supporting text-destructive">
              请修正上方标注的 {errorCount} 项配置后再提交。
            </p>
          ) : form.submitBlockerHint ? (
            <p className="text-caption text-muted-foreground">{form.submitBlockerHint}</p>
          ) : null}
        </div>
        <DialogFooter className="shrink-0">
          {saving ? (
            <Button type="button" variant="outline" onClick={form.abortSave}>
              中止测试
            </Button>
          ) : current ? (
            <Button type="button" variant="outline" onClick={onCancel}>
              返回概览
            </Button>
          ) : null}
          <Button type="submit" disabled={!form.canSubmit}>
            {saving && <Spinner aria-hidden="true" />}
            {saving ? '正在测试并保存…' : '测试连通并保存'}
          </Button>
        </DialogFooter>
      </div>
    </form>
  );
}
