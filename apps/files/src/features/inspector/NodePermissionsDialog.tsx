import { useEffect, useState } from 'react';
import type {
  FileAccessTier,
  FileNode,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  notify,
  ScrollArea,
  SelectControl,
  Switch,
  ToneBadge,
} from '@swhi/system-ui';
import {
  fetchAclPrincipals,
  fetchNodeAcl,
  fetchResourceAccessExplanation,
  updateNodeSecurityPolicy,
  type AclPrincipalsResponse,
  type NodeAclResponse,
  type ResourceAccessExplanation,
} from '../../api';
import {
  formatAccessTierLabel,
  formatSensitivityLabel,
} from '../preview/permission-labels';
import { NodeAclRulesSection, type EditableAclEntry } from './NodeAclRulesSection';
import { NodeStoragePolicySection } from './NodeStoragePolicySection';

const SENSITIVITY_OPTIONS: Array<{ value: FileSensitivityLevel; label: string }> = [
  { value: 'public', label: '公开（全院可见上限）' },
  { value: 'internal', label: '内部（默认标准等级）' },
  { value: 'controlled', label: '受控（仅受控许可人员可访问）' },
];

const MAX_TIER_OPTIONS: Array<{ value: FileAccessTier; label: string }> = [
  { value: 'full', label: '不限（按授权自身档位）' },
  { value: 'download_watermarked', label: '最高下载留痕（强制带水印）' },
  { value: 'preview_only', label: '最高仅在线预览（禁止下载·带水印）' },
];

export function NodePermissionsDialog({
  node,
  onClose,
  onChange,
}: {
  node: FileNode;
  onClose: () => void;
  onChange: () => Promise<void>;
}) {
  const canManage = node.capabilities.includes('manageAcl');
  const [explain, setExplain] = useState<ResourceAccessExplanation | null>(null);
  const [acl, setAcl] = useState<NodeAclResponse | null>(null);
  const [candidates, setCandidates] = useState<AclPrincipalsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [sensitivityLevel, setSensitivityLevel] = useState<FileSensitivityLevel>(
    node.sensitivityLevel ?? 'internal'
  );
  const [noExternalShare, setNoExternalShare] = useState(Boolean(node.noExternalShare));
  const [maxAccessTier, setMaxAccessTier] = useState<FileAccessTier>(
    node.maxAccessTier ?? 'full'
  );

  const [aclInherit, setAclInherit] = useState(true);
  const [entries, setEntries] = useState<EditableAclEntry[]>([]);

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    const tasks: Array<Promise<void>> = [
      fetchResourceAccessExplanation(node.id, node.pinnedVersionId ?? undefined, ac.signal).then(
        (res) => {
          if (ac.signal.aborted) return;
          setExplain(res);
          setSensitivityLevel(res.policy.sensitivityLevel);
          setNoExternalShare(res.policy.noExternalShare);
          setMaxAccessTier(res.policy.maxAccessTier);
        }
      ),
    ];
    if (canManage) {
      tasks.push(
        fetchNodeAcl(node.id, ac.signal).then((res) => {
          if (ac.signal.aborted) return;
          setAcl(res);
          setAclInherit(res.aclInherit);
          setEntries(
            res.entries.map((e) => ({
              principalType: e.principalType,
              principalId: e.principalId,
              principalLabel: e.principalLabel,
              effect: e.effect,
              actions: e.actions,
              inherit: e.inherit,
            }))
          );
        }),
        fetchAclPrincipals('', ac.signal)
          .then((res) => {
            if (!ac.signal.aborted) setCandidates(res);
          })
          .catch(() => {})
      );
    }
    void Promise.all(tasks)
      .catch((err: unknown) => {
        if (!ac.signal.aborted) {
          notify.error(err instanceof Error ? err.message : '加载权限信息失败');
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [canManage, node.id, node.pinnedVersionId]);

  const handleSavePolicy = async () => {
    setSaving(true);
    try {
      await updateNodeSecurityPolicy(node.id, {
        sensitivityLevel,
        noExternalShare,
        maxAccessTier,
      });
      notify.success('安全约束策略已保存');
      await onChange();
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '保存安全策略失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>权限、分桶与安全策略</DialogTitle>
          <DialogDescription className="truncate">
            {node.name} · {node.virtualPath}
          </DialogDescription>
        </DialogHeader>

        {loading && (
          <p role="status" className="text-control text-muted-foreground">
            正在诊断权限与安全策略…
          </p>
        )}

        <ScrollArea className="max-h-[72vh] pe-2">
          <div className="space-y-4">
            {explain && (
              <section className="space-y-2 rounded-xl border border-border bg-secondary/30 p-3 text-caption">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">当前账号权限诊断</span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <ToneBadge tone={explain.allowed ? 'success' : 'danger'}>
                      {explain.allowed ? '允许访问' : '访问受限'}
                    </ToneBadge>
                    <ToneBadge tone="neutral">
                      密级：{formatSensitivityLabel(explain.policy.sensitivityLevel)}
                    </ToneBadge>
                    <ToneBadge tone={explain.watermark ? 'warning' : 'brand'}>
                      {formatAccessTierLabel(explain.effectiveTier)}
                    </ToneBadge>
                  </div>
                </div>
                <div className="text-muted-foreground">
                  生效动作：{explain.effectiveActions.length ? explain.effectiveActions.join('、') : '无'}
                </div>
                {explain.via.length > 0 && (
                  <ul className="space-y-1 pt-1">
                    {explain.via.map((v, idx) => (
                      <li key={idx} className="text-foreground">
                        · [{v.path === 'ownership' ? '所有权' : v.path === 'container' ? '目录规则' : '授权记录'}] {v.summary}
                      </li>
                    ))}
                  </ul>
                )}
                {explain.deniedBy && (
                  <p className="text-danger">拦截原因：{explain.deniedBy.reason}</p>
                )}
              </section>
            )}

            {node.kind === 'folder' && (
              <NodeStoragePolicySection nodeId={node.id} onSaved={onChange} />
            )}

            {canManage && acl && (
              <NodeAclRulesSection
                nodeId={node.id}
                aclInherit={aclInherit}
                entries={entries}
                candidates={candidates}
                saving={saving}
                onAclInheritChange={setAclInherit}
                onEntriesChange={setEntries}
                onSavingChange={setSaving}
                onAclUpdated={async (updated) => {
                  setAcl(updated);
                  setEntries(
                    updated.entries.map((e) => ({
                      principalType: e.principalType,
                      principalId: e.principalId,
                      principalLabel: e.principalLabel,
                      effect: e.effect,
                      actions: e.actions,
                      inherit: e.inherit,
                    }))
                  );
                  await onChange();
                }}
              />
            )}

            {canManage && (
              <section className="space-y-2.5 border-t border-border pt-3">
                <div className="text-control font-semibold text-foreground">
                  强制访问约束（MAC · 实时覆盖历史分享与聊天附件）
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <SelectControl
                    label="资源敏感度等级"
                    value={sensitivityLevel}
                    disabled={saving}
                    onChange={(v) => setSensitivityLevel(v as FileSensitivityLevel)}
                    options={SENSITIVITY_OPTIONS}
                  />
                  <SelectControl
                    label="非管理员最高访问档位"
                    value={maxAccessTier}
                    disabled={saving}
                    onChange={(v) => setMaxAccessTier(v as FileAccessTier)}
                    options={MAX_TIER_OPTIONS}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-caption text-foreground">
                    <Switch
                      checked={noExternalShare}
                      disabled={saving}
                      onCheckedChange={setNoExternalShare}
                    />
                    禁止外发（立即阻断项目/部门外部会话与非成员授权）
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => void handleSavePolicy()}
                  >
                    保存安全策略
                  </Button>
                </div>
              </section>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
