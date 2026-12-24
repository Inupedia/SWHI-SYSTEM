import React, { useState } from 'react';
import type { AdminBlobLookupItem } from '@swhi/system-contracts';
import type { PlatformSdk } from '@swhi/api-client/platform';
import {
  Button,
  Input,
  SettingsGroup,
  SettingsRow,
  Switch,
  ToneBadge,
  messageOf,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import { AlertTriangle, Search, Trash2 } from '@swhi/system-ui/icons';
import { formatStorageBytes } from './storage-format';

export interface BlobDestroySectionProps {
  sdk: PlatformSdk;
  onDestroyed: () => Promise<void> | void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const BlobDestroySection: React.FC<BlobDestroySectionProps> = ({ sdk, onDestroyed }) => {
  const confirm = useConfirm();
  const [lookupQuery, setLookupQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupItems, setLookupItems] = useState<AdminBlobLookupItem[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  const [blobId, setBlobId] = useState('');
  const [reason, setReason] = useState('');
  const [overrideRetention, setOverrideRetention] = useState(false);
  const [destroying, setDestroying] = useState(false);

  const cleanBlobId = blobId.trim();
  const cleanReason = reason.trim();
  const canDestroy = UUID_RE.test(cleanBlobId) && cleanReason.length >= 2;

  const handleLookup = async () => {
    const q = lookupQuery.trim();
    if (q.length < 2) {
      notify.error('请输入至少 2 个字符的文件名、节点 UUID 或 SHA-256 前缀');
      return;
    }
    setSearching(true);
    try {
      const res = await sdk.admin.lookupAdminStorageBlobs({ query: q });
      setLookupItems(res.items);
      setHasSearched(true);
    } catch (err) {
      notify.error(messageOf(err, '检索托管物理对象失败'));
    } finally {
      setSearching(false);
    }
  };

  const handleDestroy = async () => {
    if (!canDestroy) return;
    const ok = await confirm({
      title: '确认执行不可逆合规物理销毁？',
      description: `将立即封锁物理对象 ${cleanBlobId} 关联的所有历史版本与分享/通讯链接（统一返回 410），删除底层存储文件并记录永久审计。`,
      confirmLabel: '确认永久销毁',
      tone: 'danger',
    });
    if (!ok) return;

    setDestroying(true);
    try {
      const res = await sdk.admin.destroyAdminStorageBlob({
        path: { blobId: cleanBlobId },
        body: {
          reason: cleanReason,
          confirmDestroy: true,
          overrideRetention,
        },
      });
      notify.success(
        res.physicalDeleted
          ? `已合规销毁物理对象（影响 ${res.affectedVersions} 个版本，所有读取入口已封锁为 410）`
          : `已封锁物理对象访问（影响 ${res.affectedVersions} 个版本），底层物理删除已排入重试队列`
      );
      setBlobId('');
      setReason('');
      setOverrideRetention(false);
      setLookupItems((prev) => prev.filter((item) => item.blobId !== cleanBlobId));
      await onDestroyed();
    } catch (err) {
      notify.error(messageOf(err, '执行合规物理销毁失败'));
    } finally {
      setDestroying(false);
    }
  };

  return (
    <SettingsGroup
      title="合规物理销毁"
      description="面向涉密或违规文件的不可逆物理销毁：支持按文件名、节点 ID 或 SHA-256 定位物理对象，立即使所有版本与分享指针返回 410。"
    >
      <div className="space-y-3 p-3.5">
        <div className="space-y-2">
          <span className="text-caption font-medium text-foreground">
            检索待销毁对象（按文件名 / 文件节点 UUID / SHA-256 前缀）
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1">
              <Input
                value={lookupQuery}
                onChange={(e) => setLookupQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleLookup();
                  }
                }}
                placeholder="输入文件名、文件节点 ID 或文件 SHA-256 校验值…"
                data-testid="input-lookup-destroy-blob"
              />
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={searching || lookupQuery.trim().length < 2}
              onClick={() => void handleLookup()}
              data-testid="btn-lookup-destroy-blob"
            >
              <Search size={13} aria-hidden="true" />
              {searching ? '检索中…' : '检索对象'}
            </Button>
          </div>

          {hasSearched && lookupItems.length === 0 ? (
            <p className="text-caption text-muted-foreground">未找到匹配的托管物理对象。</p>
          ) : null}

          {lookupItems.length > 0 ? (
            <div className="divide-y divide-border/60 rounded-md border border-border/70 bg-surface-secondary/25">
              {lookupItems.map((item) => (
                <div
                  key={item.blobId}
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-caption"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-medium text-foreground">
                      <span className="truncate">
                        {item.sampleFileNames.length > 0
                          ? item.sampleFileNames.join('、')
                          : item.blobId}
                      </span>
                      <ToneBadge
                        tone={
                          item.state === 'destroyed'
                            ? 'danger'
                            : item.state === 'active'
                              ? 'info'
                              : 'neutral'
                        }
                      >
                        {item.state}
                      </ToneBadge>
                      {item.protectedVersionCount > 0 ? (
                        <ToneBadge tone="warning">
                          提资/归档保护 {item.protectedVersionCount}
                        </ToneBadge>
                      ) : null}
                    </div>
                    <div className="truncate text-muted-foreground">
                      UUID {item.blobId} · {formatStorageBytes(item.sizeBytes)} · 关联{' '}
                      {item.versionCount} 个版本
                      {item.backendLabel ? ` · ${item.backendLabel}` : ''}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={item.state === 'destroyed'}
                    onClick={() => {
                      setBlobId(item.blobId);
                      if (item.protectedVersionCount > 0) {
                        notify.info('该对象包含正式提资或归档保留版本，强制销毁需开启保留锁覆盖');
                      }
                    }}
                  >
                    {blobId.trim() === item.blobId ? '已选定' : '选定'}
                  </Button>
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div className="grid grid-cols-1 gap-3 @[34rem]/settings:grid-cols-2">
          <label className="space-y-1">
            <span className="text-caption font-medium text-foreground">待销毁物理对象 UUID</span>
            <Input
              value={blobId}
              onChange={(e) => setBlobId(e.target.value)}
              placeholder="从上方检索结果选定或直接粘贴对象 UUID"
              data-testid="input-destroy-blob-id"
            />
          </label>
          <label className="space-y-1">
            <span className="text-caption font-medium text-foreground">合规销毁依据与原因（必填）</span>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="如：保密办通知单 #2026-19 违规涉密图纸清理"
              data-testid="input-destroy-blob-reason"
            />
          </label>
        </div>

        <div className="rounded-md border border-border/70 bg-surface-secondary/25">
          <SettingsRow
            label="覆盖正式提资与归档保留锁"
            hint="默认阻止销毁包含正式提资或归档版本的对象；仅在保密合规强制要求时开启。"
            control={
              <div className="flex items-center gap-2">
                <ToneBadge tone={overrideRetention ? 'warning' : 'neutral'}>
                  {overrideRetention ? '允许覆盖保留' : '默认受保护'}
                </ToneBadge>
                <Switch checked={overrideRetention} onCheckedChange={setOverrideRetention} />
              </div>
            }
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
            <AlertTriangle size={13} aria-hidden="true" />
            销毁操作不可撤销，点击按钮后将弹出确认框。
          </span>
          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={!canDestroy || destroying}
            onClick={() => void handleDestroy()}
            data-testid="btn-confirm-destroy-blob"
          >
            <Trash2 size={13} aria-hidden="true" />
            {destroying ? '销毁中…' : '执行合规永久销毁'}
          </Button>
        </div>
      </div>
    </SettingsGroup>
  );
};
