import {
  FACTORY_MODEL_PROVIDERS,
  type DiscoveredModel,
  type ModelProvider,
} from '@swhi/app-factory-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  Card,
  CardContent,
  FeedbackModal,
  Field,
  FieldError,
  FieldLabel,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  Switch,
} from '@swhi/system-ui';
import { AlertTriangle, RefreshCw, ScanEye } from '@swhi/system-ui/icons';
import { ApiKeyField } from './ApiKeyField';
import { ModelPickerField } from './ModelPickerField';
import { VISUAL_PROVIDER_ORDER, type ConnectionDraft, type FieldErrors } from './model-settings-utils';

export interface VisualConnectionSectionProps {
  draft: ConnectionDraft;
  visualCanonicalUrl: string;
  visualApiKey: string;
  canReuseVisualKey: boolean;
  needsVisionWarning: boolean;
  activeVisualModels: DiscoveredModel[];
  visualDiscovering: boolean;
  visualDiscoverInfo: string | null;
  visualDiscoverError: string | null;
  onDismissVisualDiscoverFeedback?: () => void;
  fieldErrors: FieldErrors;
  saving: boolean;
  onToggleSeparateVisual: (checked: boolean) => void;
  onEnableRecommendedVisual: () => void;
  onSelectVisualProvider: (provider: ModelProvider) => void;
  onChangeVisualBaseUrl: (value: string) => void;
  onChangeVisualApiKey: (value: string) => void;
  onChangeVisualModel: (value: string) => void;
  onDiscoverVisualModels: () => void;
}

export function VisualConnectionSection({
  draft,
  visualCanonicalUrl,
  visualApiKey,
  canReuseVisualKey,
  needsVisionWarning,
  activeVisualModels,
  visualDiscovering,
  visualDiscoverInfo,
  visualDiscoverError,
  onDismissVisualDiscoverFeedback,
  fieldErrors,
  saving,
  onToggleSeparateVisual,
  onEnableRecommendedVisual,
  onSelectVisualProvider,
  onChangeVisualBaseUrl,
  onChangeVisualApiKey,
  onChangeVisualModel,
  onDiscoverVisualModels,
}: VisualConnectionSectionProps) {
  return (
    <Card className="border-border bg-surface-secondary/35 shadow-none">
      <CardContent className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <ScanEye className="size-4 text-primary" aria-hidden="true" />
              <h3 className="text-control font-semibold">多模态视觉验收模型</h3>
            </div>
            <p className="text-caption text-muted-foreground">
              用于验收阶段检查页面截图，需支持图片识别。
            </p>
          </div>
          <label className="flex items-center gap-2 text-supporting text-foreground">
            <Switch
              checked={draft.useSeparateVisual}
              disabled={saving}
              onCheckedChange={onToggleSeparateVisual}
            />
            <span>独立视觉服务商</span>
          </label>
        </div>

        {needsVisionWarning && (
          <Alert variant="warning">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>DeepSeek 官方接口暂不支持图片视觉验收</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>请开启右上角「独立视觉服务商」，选择通义千问、智谱或 Kimi 等支持视觉的模型。</p>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={onEnableRecommendedVisual}
              >
                一键启用独立视觉服务商
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {draft.useSeparateVisual && (
          <div className="space-y-3.5 rounded-xl border border-border bg-card p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label htmlFor="factory-visual-provider" className="text-supporting font-medium">
                视觉服务商
              </Label>
              <Button
                type="button"
                variant="secondary"
                size="xs"
                disabled={saving || visualDiscovering}
                onClick={onDiscoverVisualModels}
              >
                {visualDiscovering ? (
                  <Spinner aria-hidden="true" className="size-3" />
                ) : (
                  <RefreshCw className="size-3" aria-hidden="true" />
                )}
                {visualDiscovering ? '拉取中…' : '拉取视觉模型'}
              </Button>
            </div>

            <Select
              disabled={saving}
              value={draft.visualProvider}
              onValueChange={(value) => onSelectVisualProvider(value as ModelProvider)}
            >
              <SelectTrigger id="factory-visual-provider" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {VISUAL_PROVIDER_ORDER.map((id) => (
                  <SelectItem key={id} value={id}>
                    {FACTORY_MODEL_PROVIDERS[id].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {draft.visualProvider === 'custom' ? (
              <Field>
                <FieldLabel htmlFor="factory-visual-base-url">视觉接口地址（HTTPS Base URL）</FieldLabel>
                <Input
                  id="factory-visual-base-url"
                  value={draft.visualBaseUrl}
                  disabled={saving}
                  spellCheck={false}
                  aria-invalid={Boolean(fieldErrors.visualBaseUrl) || undefined}
                  placeholder="https://api.example.com/v1"
                  onChange={(event) => onChangeVisualBaseUrl(event.target.value)}
                />
                {fieldErrors.visualBaseUrl && <FieldError>{fieldErrors.visualBaseUrl}</FieldError>}
              </Field>
            ) : (
              <p className="font-mono text-caption text-muted-foreground">
                视觉端点：{visualCanonicalUrl}
              </p>
            )}

            <ApiKeyField
              id="factory-visual-key"
              label="视觉服务商 API Key"
              value={visualApiKey}
              onChange={onChangeVisualApiKey}
              canReuseSaved={canReuseVisualKey}
              savedBadgeLabel="已保存密钥 · 留空沿用"
              placeholderWhenSaved="留空沿用已保存的视觉 API Key"
              placeholderWhenEmpty="粘贴视觉服务商 API Key"
              showLabel="显示视觉 API Key"
              hideLabel="隐藏视觉 API Key"
              disabled={saving}
              error={fieldErrors.visualApiKey}
            />

            <FeedbackModal
              open={Boolean(visualDiscoverInfo)}
              resetKey={visualDiscoverInfo}
              tone="success"
              title="已拉取视觉模型列表"
              message={visualDiscoverInfo ?? ''}
              onDismiss={onDismissVisualDiscoverFeedback}
            />
            <FeedbackModal
              open={Boolean(visualDiscoverError)}
              resetKey={visualDiscoverError}
              tone="error"
              title="拉取视觉模型失败"
              message={visualDiscoverError ?? ''}
              onDismiss={onDismissVisualDiscoverFeedback}
            />
          </div>
        )}

        <ModelPickerField
          id="factory-visual-model-id"
          label="视觉验收模型"
          description="优先选择带有「视觉」标识的多模态模型（如 qwen3-vl-plus、glm-4.6v、kimi-k2.5）。"
          value={draft.visualModel}
          onChange={onChangeVisualModel}
          models={activeVisualModels}
          prefer="vision"
          disabled={saving}
          error={fieldErrors.visualModel}
        />
      </CardContent>
    </Card>
  );
}
