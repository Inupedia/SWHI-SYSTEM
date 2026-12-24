import { useEffect, useState, type FormEvent } from 'react';
import type {
  FileAccessTier,
  FileAclAction,
  FileAclPrincipalType,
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
  FeedbackModal,
  Input,
  ScrollArea,
  SelectControl,
  Switch,
  ToneBadge,
} from '@swhi/system-ui';
import { Trash2 } from '@swhi/system-ui/icons';
import {
  fetchNodeAcl,
  fetchResourceAccessExplanation,
  updateNodeAcl,
  updateNodeSecurityPolicy,
  type NodeAclResponse,
  type ResourceAccessExplanation,
} from '../../api';
import {
  formatAccessTierLabel,
  formatSensitivityLabel,
} from '../preview/permission-labels';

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

const PRINCIPAL_TYPE_OPTIONS: Array<{ value: FileAclPrincipalType; label: string }> = [
  { value: 'project_role', label: '项目 / 专业角色' },
  { value: 'dept', label: '部门全体成员' },
  { value: 'dept_lead', label: '部门负责人' },
  { value: 'org_role', label: '平台组织角色' },
  { value: 'user', label: '个人用户 ID / 登录名' },
];

const ACL_PRESET_OPTIONS = [
  { value: 'preview_only', label: '仅在线预览（browse + preview）' },
  { value: 'read', label: '标准只读（browse + preview + download）' },
  { value: 'write', label: '专业读写（只读 + upload + edit + delete + share）' },
  { value: 'deny_download', label: '显式拒绝下载（deny download）' },
];

function actionsForPreset(preset: string): { effect: 'allow' | 'deny'; actions: FileAclAction[] } {
  switch (preset) {
    case 'preview_only':
      return { effect: 'allow', actions: ['browse', 'preview'] };
    case 'write':
      return {
        effect: 'allow',
        actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'share', 'submit'],
      };
    case 'deny_download':
      return { effect: 'deny', actions: ['download'] };
    case 'read':
    default:
      return { effect: 'allow', actions: ['browse', 'preview', 'download'] };
  }
}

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
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [sensitivityLevel, setSensitivityLevel] = useState<FileSensitivityLevel>(
    node.sensitivityLevel ?? 'internal'
  );
  const [noExternalShare, setNoExternalShare] = useState(Boolean(node.noExternalShare));
  const [maxAccessTier, setMaxAccessTier] = useState<FileAccessTier>(
    node.maxAccessTier ?? 'full'
  );

  const [aclInherit, setAclInherit] = useState(true);
  const [entries, setEntries] = useState<
    Array<{
      principalType: FileAclPrincipalType;
      principalId: string;
      effect: 'allow' | 'deny';
      actions: FileAclAction[];
      inherit: boolean;
    }>
  >([]);
  const [newPrincipalType, setNewPrincipalType] = useState<FileAclPrincipalType>('project_role');
  const [newPrincipalId, setNewPrincipalId] = useState('');
  const [newPreset, setNewPreset] = useState('read');

  useEffect(() => {
    const ac = new AbortController();
    setLoading(true);
    setError('');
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
              effect: e.effect,
              actions: e.actions,
              inherit: e.inherit,
            }))
          );
        })
      );
    }
    void Promise.all(tasks)
      .catch((err: unknown) => {
        if (!ac.signal.aborted) {
          setError(err instanceof Error ? err.message : '加载权限信息失败');
        }
      })
      .finally(() => {
        if (!ac.signal.aborted) setLoading(false);
      });
    return () => ac.abort();
  }, [canManage, node.id, node.pinnedVersionId]);

  const handleSavePolicy = async () => {
    setSaving(true);
    setError('');
    try {
      await updateNodeSecurityPolicy(node.id, {
        sensitivityLevel,
        noExternalShare,
        maxAccessTier,
      });
      await onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存安全策略失败');
    } finally {
      setSaving(false);
    }
  };

  const handleAddAclRule = (e: FormEvent) => {
    e.preventDefault();
    const pid = newPrincipalId.trim();
    if (!pid) return;
    const { effect, actions } = actionsForPreset(newPreset);
    setEntries((prev) => [
      ...prev.filter((item) => !(item.principalType === newPrincipalType && item.principalId === pid && item.effect === effect)),
      { principalType: newPrincipalType, principalId: pid, effect, actions, inherit: true },
    ]);
    setNewPrincipalId('');
  };

  const handleSaveAcl = async () => {
    setSaving(true);
    setError('');
    try {
      const updated = await updateNodeAcl(node.id, {
        aclInherit,
        entries,
      });
      setAcl(updated);
      await onChange();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存目录权限规则失败');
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
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>权限与安全策略</DialogTitle>
          <DialogDescription className="truncate">{node.name}</DialogDescription>
        </DialogHeader>

        <FeedbackModal
          open={Boolean(error)}
          resetKey={error}
          tone="error"
          title="权限与安全策略操作失败"
          message={error}
          onDismiss={() => setError('')}
        />
        {loading && (
          <p role="status" className="text-control text-muted-foreground">
            正在诊断权限与安全策略…
          </p>
        )}

        <ScrollArea className="max-h-[70vh] pe-2">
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
                  <Button type="button" size="sm" disabled={saving} onClick={() => void handleSavePolicy()}>
                    保存安全策略
                  </Button>
                </div>
              </section>
            )}

            {canManage && acl && (
              <section className="space-y-2.5 border-t border-border pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-control font-semibold text-foreground">
                    节点 ReBAC 权限规则（部门 / 项目专业 / 角色）
                  </span>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-caption text-muted-foreground">
                    <Switch
                      checked={aclInherit}
                      disabled={saving}
                      onCheckedChange={setAclInherit}
                    />
                    继承父级目录权限
                  </label>
                </div>

                <form onSubmit={handleAddAclRule} className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <SelectControl
                    label="主体类型"
                    value={newPrincipalType}
                    disabled={saving}
                    onChange={(v) => setNewPrincipalType(v as FileAclPrincipalType)}
                    options={PRINCIPAL_TYPE_OPTIONS}
                  />
                  <SelectControl
                    label="权限模板"
                    value={newPreset}
                    disabled={saving}
                    onChange={setNewPreset}
                    options={ACL_PRESET_OPTIONS}
                  />
                  <div className="flex gap-1.5">
                    <Input
                      aria-label="权限主体标识"
                      placeholder="如 proj#discipline:水工"
                      value={newPrincipalId}
                      disabled={saving}
                      onChange={(e) => setNewPrincipalId(e.target.value)}
                      className="min-w-0 flex-1"
                    />
                    <Button type="submit" variant="outline" disabled={!newPrincipalId.trim() || saving}>
                      添加
                    </Button>
                  </div>
                </form>

                {entries.length > 0 ? (
                  <ul className="divide-y rounded-lg border border-border px-3">
                    {entries.map((entry, idx) => (
                      <li key={`${entry.principalType}:${entry.principalId}:${entry.effect}:${idx}`} className="flex items-center justify-between gap-2 py-2 text-caption">
                        <div className="min-w-0">
                          <span className="font-medium text-foreground">
                            [{entry.principalType}] {entry.principalId}
                          </span>
                          <span className="ms-2 text-muted-foreground">
                            {entry.effect === 'deny' ? '拒绝' : '允许'}：{entry.actions.join(', ')}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          aria-label="移除规则"
                          onClick={() => setEntries((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="size-3.5 text-danger" />
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-caption text-muted-foreground">当前节点暂无显式自定义规则。</p>
                )}

                <div className="flex justify-end">
                  <Button type="button" size="sm" disabled={saving} onClick={() => void handleSaveAcl()}>
                    保存节点权限规则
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
