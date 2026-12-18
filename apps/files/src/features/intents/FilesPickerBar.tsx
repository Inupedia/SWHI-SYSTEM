import React from 'react';
import { FILES_PICK_MAX_ITEMS, type FileNode } from '@swhi/system-contracts';
import { Button, Checkbox, Spinner, ToneBadge } from '@swhi/system-ui';
import { AlertCircle, Check, Lock, RefreshCw, X } from '@swhi/system-ui/icons';
import type { PickerIntentRoute } from './files-intent';
import type { PickerVersionConflict } from './useFilesPicker';

export interface FilesPickerBannerProps {
  picker: PickerIntentRoute;
  pinReferenceRevision: boolean;
  onPinReferenceRevisionChange: (pinned: boolean) => void;
  ineligibleSectionHint?: string | null;
}

export const FilesPickerBanner: React.FC<FilesPickerBannerProps> = ({
  picker,
  pinReferenceRevision,
  onPinReferenceRevisionChange,
  ineligibleSectionHint,
}) => {
  const isSubmission = picker.purpose === 'submission';

  return (
    <div
      data-testid="files-picker-banner"
      role="region"
      aria-label="文件选择模式说明"
      className="flex shrink-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-accent/40 px-3.5 py-2.5 text-control"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <ToneBadge tone={isSubmission ? 'brand' : 'neutral'}>
          {isSubmission ? (
            <span className="inline-flex items-center gap-1">
              <Lock className="size-3" aria-hidden="true" />
              正式提资 · 强锁版本
            </span>
          ) : (
            '文件引用选择'
          )}
        </ToneBadge>
        <span className="text-supporting text-foreground">
          {isSubmission
            ? '仅支持选择企业托管空间中的活跃文件，将精确锁定您确认的版本并随业务提资生效防误删。'
            : '选择企业托管空间中的活跃文件以生成跨应用引用。'}
        </span>
        <ToneBadge tone="neutral">
          {picker.multiple ? `多选 · 最多 ${FILES_PICK_MAX_ITEMS} 项` : '单选'}
        </ToneBadge>
        {picker.accept.length > 0 && (
          <ToneBadge tone="neutral" data-testid="files-picker-accept-badge">
            类型：{picker.accept.join('、')}
          </ToneBadge>
        )}
      </div>

      {!isSubmission && (
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-caption text-foreground">
          <Checkbox
            checked={pinReferenceRevision}
            onCheckedChange={(checked) => onPinReferenceRevisionChange(checked === true)}
            aria-label="锁定当前版本（固定快照）"
            data-testid="picker-pin-version-checkbox"
          />
          <span>锁定当前版本</span>
        </label>
      )}

      {ineligibleSectionHint && (
        <div
          role="status"
          data-testid="files-picker-source-hint"
          className="flex w-full items-center gap-1.5 text-caption text-warning"
        >
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{ineligibleSectionHint}</span>
        </div>
      )}
    </div>
  );
};

export interface FilesPickerFooterProps {
  picker: PickerIntentRoute;
  pickedNodes: FileNode[];
  submitting: boolean;
  error: string | null;
  versionConflict?: PickerVersionConflict | null;
  onRefreshConflict?: () => void;
  onRemovePicked: (nodeId: string) => void;
  onClearPicked: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const FilesPickerFooter: React.FC<FilesPickerFooterProps> = ({
  picker,
  pickedNodes,
  submitting,
  error,
  versionConflict,
  onRefreshConflict,
  onRemovePicked,
  onClearPicked,
  onCancel,
  onConfirm,
}) => {
  const count = pickedNodes.length;
  const maxLabel = picker.multiple ? `${count} / ${FILES_PICK_MAX_ITEMS}` : `${count} / 1`;

  return (
    <div
      data-testid="files-picker-footer"
      role="region"
      aria-label="文件选择确认栏"
      className="flex shrink-0 flex-col gap-2 border-t border-border/80 bg-card px-3.5 py-2.5"
    >
      {versionConflict && (
        <div
          role="alert"
          data-testid="files-picker-version-conflict"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning-soft px-3 py-2 text-caption text-warning"
        >
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
            <span className="min-w-0 flex-1 break-words">
              「{versionConflict.fileName}」版本已变化（已选 V{versionConflict.expectedVersion}）：
              {versionConflict.message}
            </span>
          </div>
          {onRefreshConflict && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              data-testid="picker-refresh-conflict-btn"
              disabled={submitting}
              onClick={onRefreshConflict}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              刷新并核对最新版
            </Button>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          data-testid="files-picker-error"
          className="flex items-center gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-1.5 text-caption text-danger"
        >
          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1 break-words">{error}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
          <span
            data-testid="files-picker-count"
            className="tabular shrink-0 text-caption font-medium text-foreground"
          >
            已选 {maxLabel} 项
          </span>

          {pickedNodes.slice(0, 6).map((node) => (
            <span
              key={node.id}
              data-testid={`picker-chip-${node.id}`}
              className="inline-flex max-w-52 items-center gap-1 rounded-md border border-border bg-surface-secondary px-2 py-0.5 text-caption text-foreground"
            >
              <span className="truncate" title={node.name}>
                {node.name}
              </span>
              <span
                className="tabular shrink-0 text-muted-foreground"
                data-testid={`picker-chip-version-${node.id}`}
              >
                V{node.version}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={`移除已选文件 ${node.name}`}
                disabled={submitting}
                onClick={() => onRemovePicked(node.id)}
                className="size-4 shrink-0 p-0 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" aria-hidden="true" />
              </Button>
            </span>
          ))}

          {count > 6 && (
            <span className="tabular text-caption text-muted-foreground">等共 {count} 项</span>
          )}

          {count > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={submitting}
              onClick={onClearPicked}
            >
              清空
            </Button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="picker-cancel-btn"
            disabled={submitting}
            onClick={onCancel}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="picker-confirm-btn"
            disabled={submitting || count === 0 || Boolean(versionConflict)}
            onClick={onConfirm}
          >
            {submitting ? (
              <>
                <Spinner className="size-3.5" aria-hidden="true" />
                正在提交…
              </>
            ) : (
              <>
                <Check className="size-3.5" aria-hidden="true" />
                {picker.purpose === 'submission' ? '锁定并确认提资' : '确认选择'}
              </>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
};
