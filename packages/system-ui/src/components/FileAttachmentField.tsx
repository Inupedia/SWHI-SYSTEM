import { useId, useRef, useState } from 'react';
import {
  PROJECT_FILE_CATEGORY_LABELS,
  type FileAttachmentController,
  type FileAttachmentItem,
  type FileVersionSummary,
  type FilesPickPurpose,
  type ProjectFileCategory,
} from '@swhi/system-contracts';
import { FolderOpen, Paperclip, RotateCcw, Upload, X } from 'lucide-react';
import { cn } from '../lib/cn';
import { messageOf, notify } from '../lib/feedback';
import { Button } from '../ui/button';
import { ToneBadge } from '../ui/tone-badge';
import { FileAttachmentRow } from './FileAttachmentRow';

export interface FileAttachmentFieldProps {
  value: readonly FileAttachmentItem[];
  onChange?: (next: FileAttachmentItem[]) => void;
  controller?: FileAttachmentController;
  projectId?: string;
  projectName?: string;
  projectCode?: string;
  category?: ProjectFileCategory;
  purpose?: FilesPickPurpose;
  businessType?: string;
  businessId?: string;
  syncEnterpriseOss?: boolean;
  multiple?: boolean;
  accept?: string[];
  readOnly?: boolean;
  disabled?: boolean;
  label?: string;
  emptyHint?: string;
  className?: string;
}

interface PendingUploadEntry {
  localId: string;
  file: File;
  progress: number;
  error: string | null;
}

function mergeAttachmentItems(
  current: readonly FileAttachmentItem[],
  incoming: readonly FileAttachmentItem[],
  multiple: boolean
): FileAttachmentItem[] {
  if (!multiple) {
    const last = incoming[incoming.length - 1];
    return last ? [last] : [...current];
  }
  const byKey = new Map<string, FileAttachmentItem>();
  for (const item of current) byKey.set(item.key, item);
  for (const item of incoming) byKey.set(item.key, item);
  return [...byKey.values()];
}

export function FileAttachmentField({
  value,
  onChange,
  controller,
  projectId,
  projectName,
  projectCode,
  category,
  purpose = 'reference',
  syncEnterpriseOss = false,
  multiple = true,
  accept,
  readOnly = false,
  disabled = false,
  label = '关联文件与工程资料',
  emptyHint,
  className,
}: FileAttachmentFieldProps) {
  const inputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const latestValueRef = useRef(value);
  latestValueRef.current = value;

  const [dragActive, setDragActive] = useState(false);
  const [picking, setPicking] = useState(false);
  const [uploads, setUploads] = useState<PendingUploadEntry[]>([]);
  const [versionsByKey, setVersionsByKey] = useState<Record<string, FileVersionSummary[]>>({});
  const [openVersionsKey, setOpenVersionsKey] = useState<string | null>(null);
  const [importingKey, setImportingKey] = useState<string | null>(null);

  const editable = !readOnly && Boolean(onChange) && Boolean(controller);
  const canPick = Boolean(editable && controller?.canPickFromFiles && controller.pickFromFiles);
  const categoryLabel = category ? PROJECT_FILE_CATEGORY_LABELS[category] : null;

  async function runSingleUpload(entry: PendingUploadEntry) {
    if (!controller || !onChange) return;
    setUploads((prev) =>
      prev.map((u) => (u.localId === entry.localId ? { ...u, error: null, progress: 5 } : u))
    );
    try {
      const uploaded = await controller.uploadFile({
        file: entry.file,
        fileName: entry.file.name,
        projectId,
        projectName,
        projectCode,
        category,
        purpose,
        syncEnterpriseOss,
        onProgress: (percent) => {
          setUploads((prev) =>
            prev.map((u) => (u.localId === entry.localId ? { ...u, progress: percent } : u))
          );
        },
      });
      setUploads((prev) => prev.filter((u) => u.localId !== entry.localId));
      const next = mergeAttachmentItems(latestValueRef.current, [uploaded], multiple);
      latestValueRef.current = next;
      onChange(next);
      notify.success(`已上传至文件中心「${uploaded.name}」`);
    } catch (err) {
      const errMsg = messageOf(err, `上传「${entry.file.name}」失败`);
      setUploads((prev) =>
        prev.map((u) => (u.localId === entry.localId ? { ...u, error: errMsg } : u))
      );
      notify.error(errMsg);
    }
  }

  async function handleFilesQueued(fileList: FileList | File[] | null) {
    if (!fileList || !editable) return;
    const rawFiles = Array.from(fileList);
    if (rawFiles.length === 0) return;
    const selectedFiles = multiple ? rawFiles : rawFiles.slice(0, 1);
    const entries: PendingUploadEntry[] = selectedFiles.map((file, idx) => ({
      localId: `${Date.now()}-${idx}-${file.name}`,
      file,
      progress: 0,
      error: null,
    }));
    setUploads((prev) => [...prev, ...entries]);
    for (const entry of entries) {
      await runSingleUpload(entry);
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }

  async function handlePickFromFiles() {
    if (!controller?.pickFromFiles || !onChange || picking || disabled) return;
    setPicking(true);
    try {
      const picked = await controller.pickFromFiles({
        purpose,
        projectId,
        category,
        multiple,
        accept,
      });
      if (picked.length > 0) {
        const next = mergeAttachmentItems(latestValueRef.current, picked, multiple);
        latestValueRef.current = next;
        onChange(next);
        notify.success(
          purpose === 'submission'
            ? `已锁定版本并选择 ${picked.length} 份提资文件`
            : `已从 Files 关联 ${picked.length} 份文件`
        );
      }
    } catch (err) {
      notify.error(messageOf(err, '从 Files 选择文件失败，请重试。'));
    } finally {
      setPicking(false);
    }
  }

  function handleDetach(item: FileAttachmentItem) {
    if (!onChange) return;
    if (item.holdId && controller?.releaseHold) {
      void controller.releaseHold(item.holdId).catch(() => {});
    }
    const next = latestValueRef.current.filter((entry) => entry.key !== item.key);
    latestValueRef.current = next;
    onChange(next);
  }

  async function handleToggleVersions(item: FileAttachmentItem) {
    if (!item.ref || !controller?.listVersions) return;
    if (openVersionsKey === item.key) {
      setOpenVersionsKey(null);
      return;
    }
    setOpenVersionsKey(item.key);
    if (!versionsByKey[item.key]) {
      try {
        const list = await controller.listVersions(item.ref.resourceId);
        setVersionsByKey((prev) => ({ ...prev, [item.key]: list }));
      } catch (err) {
        notify.error(messageOf(err, '读取历史版本失败'));
      }
    }
  }

  function handleSelectRevision(item: FileAttachmentItem, version: FileVersionSummary | 'latest') {
    if (!item.ref || !onChange) return;
    const nextRef =
      version === 'latest'
        ? { v: 1 as const, resourceId: item.ref.resourceId, revision: { mode: 'latest' as const } }
        : {
            v: 1 as const,
            resourceId: item.ref.resourceId,
            revision: { mode: 'pinned' as const, versionId: version.versionId },
          };
    const updatedItem: FileAttachmentItem = {
      ...item,
      key:
        nextRef.revision.mode === 'pinned'
          ? `ref:${nextRef.resourceId}:${nextRef.revision.versionId}`
          : `ref:${nextRef.resourceId}:latest`,
      ref: nextRef,
      ...(version !== 'latest'
        ? {
            version: version.version,
            versionId: version.versionId,
            sizeBytes: version.sizeBytes,
            retentionState: version.retentionState,
          }
        : {}),
    };
    const next = latestValueRef.current.map((entry) =>
      entry.key === item.key ? updatedItem : entry
    );
    latestValueRef.current = next;
    onChange(next);
    setOpenVersionsKey(null);
  }

  async function handleImportLegacyOss(item: FileAttachmentItem) {
    if (!controller?.importLegacyOssItem || importingKey) return;
    setImportingKey(item.key);
    try {
      const imported = await controller.importLegacyOssItem(item, {
        projectId,
        projectName,
        projectCode,
        category,
      });
      if (onChange) {
        const next = latestValueRef.current.map((entry) =>
          entry.key === item.key ? imported : entry
        );
        latestValueRef.current = next;
        onChange(next);
      }
      notify.success(`已归入统一文件中心「${imported.name}」`);
    } catch (err) {
      notify.error(messageOf(err, '归入统一文件中心失败'));
    } finally {
      setImportingKey(null);
    }
  }

  const defaultHint = readOnly
    ? '暂无关联附件。'
    : `支持拖拽或上传文件至${categoryLabel ? `项目「${categoryLabel}」目录` : '统一文件中心'}${canPick ? '，或直接从 Files 选择已有成果（零重复拷贝）' : ''}。`;

  return (
    <div
      className={cn('space-y-2', className)}
      onDragOver={(event) => {
        if (!editable || disabled) return;
        event.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={() => setDragActive(false)}
      onDrop={(event) => {
        if (!editable || disabled) return;
        event.preventDefault();
        setDragActive(false);
        void handleFilesQueued(event.dataTransfer.files);
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex flex-wrap items-center gap-1.5 text-control font-medium text-foreground">
          <Paperclip size={14} aria-hidden="true" />
          {label}
          {categoryLabel && <ToneBadge tone="info">{categoryLabel}</ToneBadge>}
          {purpose === 'submission' && <ToneBadge tone="warning">正式提资锁定</ToneBadge>}
          {value.length > 0 && <ToneBadge tone="neutral">{value.length} 个</ToneBadge>}
        </span>

        {editable && (
          <div className="flex flex-wrap items-center gap-1.5">
            <input
              ref={fileInputRef}
              id={inputId}
              type="file"
              multiple={multiple}
              accept={accept?.join(',')}
              className="sr-only"
              disabled={disabled}
              onChange={(event) => void handleFilesQueued(event.target.files)}
            />
            {canPick && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={disabled || picking}
                onClick={() => void handlePickFromFiles()}
              >
                <FolderOpen size={14} aria-hidden="true" />
                {picking ? '正在选择…' : '从 Files 选择'}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              上传本地文件
            </Button>
          </div>
        )}
      </div>

      {uploads.length > 0 && (
        <ul className="space-y-1.5" aria-label="正在上传的文件">
          {uploads.map((u) => (
            <li
              key={u.localId}
              className="rounded-lg border border-border bg-surface-secondary px-3 py-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-control text-foreground">{u.file.name}</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-caption text-muted-foreground tabular">
                    {u.error ? '失败' : `${u.progress}%`}
                  </span>
                  {u.error && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void runSingleUpload(u)}
                    >
                      <RotateCcw size={13} aria-hidden="true" />
                      重试
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    aria-label={`取消 ${u.file.name}`}
                    onClick={() =>
                      setUploads((prev) => prev.filter((item) => item.localId !== u.localId))
                    }
                  >
                    <X size={13} aria-hidden="true" />
                  </Button>
                </div>
              </div>
              {u.error ? (
                <p className="mt-1 text-caption text-destructive">{u.error}</p>
              ) : (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all"
                    style={{ width: `${Math.max(4, u.progress)}%` }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {value.length === 0 && uploads.length === 0 ? (
        <div
          className={cn(
            'rounded-lg border border-dashed px-3 py-2.5 text-supporting text-muted-foreground transition-colors',
            dragActive ? 'border-primary bg-primary/5 text-foreground' : 'border-border'
          )}
        >
          {emptyHint ?? defaultHint}
        </div>
      ) : (
        <ul className="space-y-1.5">
          {value.map((item) => (
            <FileAttachmentRow
              key={item.key}
              item={item}
              editable={editable}
              readOnly={readOnly}
              hasOnChange={Boolean(onChange)}
              purpose={purpose}
              controller={controller}
              versionList={versionsByKey[item.key]}
              versionsOpen={openVersionsKey === item.key}
              importing={importingKey === item.key}
              onToggleVersions={(target) => void handleToggleVersions(target)}
              onSelectRevision={handleSelectRevision}
              onImportLegacyOss={(target) => void handleImportLegacyOss(target)}
              onDetach={handleDetach}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
