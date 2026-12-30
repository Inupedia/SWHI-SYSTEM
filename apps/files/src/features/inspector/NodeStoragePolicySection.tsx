import { useEffect, useState } from 'react';
import {
  Button,
  Input,
  notify,
  SelectControl,
  ToneBadge,
} from '@swhi/system-ui';
import {
  fetchNodeStoragePolicy,
  updateNodeStoragePolicy,
  type NodeStoragePolicyResponse,
} from '../../api';
import { formatBytes } from '../../file-handlers';

const INHERIT_BACKEND_VALUE = '__inherit__';
const GIB_BYTES = 1024 * 1024 * 1024;

function formatQuotaGibInput(bytes: number | null | undefined): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '';
  const gib = bytes / GIB_BYTES;
  if (gib >= 0.1) return String(Math.round(gib * 100) / 100);
  return String(Number(gib.toPrecision(6)));
}

export function NodeStoragePolicySection({
  nodeId,
  onSaved,
}: {
  nodeId: string;
  onSaved: () => Promise<void>;
}) {
  const [data, setData] = useState<NodeStoragePolicyResponse | null>(null);
  const [selectedBackendId, setSelectedBackendId] = useState<string>(INHERIT_BACKEND_VALUE);
  const [quotaGibText, setQuotaGibText] = useState<string>('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void fetchNodeStoragePolicy(nodeId, ac.signal)
      .then((res) => {
        if (ac.signal.aborted) return;
        setData(res);
        setSelectedBackendId(res.storagePolicy.explicitBackendId ?? INHERIT_BACKEND_VALUE);
        setQuotaGibText(formatQuotaGibInput(res.storagePolicy.explicitQuotaBytes));
      })
      .catch(() => {
        // Non-blocking diagnostic section for non-managed mounts
      });
    return () => ac.abort();
  }, [nodeId]);

  if (!data) return null;
  const { storagePolicy, canConfigureStorage, availableBackends } = data;
  const isExplicitlyRouted = Boolean(storagePolicy.explicitBackendId);

  const handleSave = async () => {
    const trimmedGib = quotaGibText.trim();
    let nextQuotaBytes: number | null = null;
    if (trimmedGib) {
      const parsedGib = Number(trimmedGib);
      if (!Number.isFinite(parsedGib) || parsedGib <= 0) {
        notify.error('请输入大于 0 的容量配额（GiB），或留空表示不单独限额');
        return;
      }
      nextQuotaBytes = Math.round(parsedGib * GIB_BYTES);
    }

    setSaving(true);
    try {
      const updated = await updateNodeStoragePolicy(nodeId, {
        storageBackendId:
          selectedBackendId === INHERIT_BACKEND_VALUE ? null : selectedBackendId,
        quotaBytes: nextQuotaBytes,
      });
      setData(updated);
      setSelectedBackendId(updated.storagePolicy.explicitBackendId ?? INHERIT_BACKEND_VALUE);
      setQuotaGibText(formatQuotaGibInput(updated.storagePolicy.explicitQuotaBytes));
      notify.success('子目录存储分桶与配额策略已保存');
      await onSaved();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '保存子目录存储策略失败');
    } finally {
      setSaving(false);
    }
  };

  const backendOptions = [
    { value: INHERIT_BACKEND_VALUE, label: '继承父级或所属空间默认存储桶' },
    ...availableBackends.map((b) => ({
      value: b.id,
      label: `${b.label}${b.bucket ? ` (${b.bucket})` : ''}${b.isDefault ? ' · 全局默认' : ''}`,
    })),
  ];

  return (
    <section
      data-testid="node-storage-policy-section"
      className="space-y-2.5 border-t border-border pt-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-control font-semibold text-foreground">
          物理存储分桶与子树配额
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {storagePolicy.effectiveBucket ? (
            <ToneBadge tone="info">桶：{storagePolicy.effectiveBucket}</ToneBadge>
          ) : (
            storagePolicy.effectiveBackendLabel && (
              <ToneBadge tone="neutral">{storagePolicy.effectiveBackendLabel}</ToneBadge>
            )
          )}
          <ToneBadge tone={isExplicitlyRouted ? 'brand' : 'neutral'}>
            {isExplicitlyRouted ? '子目录专属分桶' : '继承空间/父级存储桶'}
          </ToneBadge>
        </div>
      </div>

      <p className="text-caption text-muted-foreground tabular">
        目录子树已用：{formatBytes(storagePolicy.subtreeUsedBytes ?? 0)}
        {typeof storagePolicy.effectiveQuotaBytes === 'number' &&
        storagePolicy.effectiveQuotaBytes > 0
          ? ` / 配额上限 ${formatBytes(storagePolicy.effectiveQuotaBytes)}`
          : ' · 未设置独立子树配额'}
      </p>

      {canConfigureStorage && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)_auto] sm:items-end">
          <SelectControl
            label="绑定目标存储桶"
            value={selectedBackendId}
            disabled={saving}
            onChange={setSelectedBackendId}
            options={backendOptions}
          />
          <div className="space-y-1">
            <span className="block text-caption text-muted-foreground">子树配额 (GiB)</span>
            <Input
              aria-label="子树容量配额 GiB"
              placeholder="留空不单独限额"
              value={quotaGibText}
              disabled={saving}
              onChange={(e) => setQuotaGibText(e.target.value)}
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saving}
            data-testid="btn-save-node-storage-policy"
            onClick={() => void handleSave()}
          >
            {saving ? '保存中…' : '保存分桶'}
          </Button>
        </div>
      )}
    </section>
  );
}
