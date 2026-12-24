import { useEffect, useState, type FormEvent } from 'react';
import type {
  FileAccessTier,
  FileGrantSubjectType,
  FileNode,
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
import {
  fetchFileSharing,
  revokeNodeShare,
  shareNode,
  updateNodeShare,
  type FileSharing,
} from '../api';
import { FilesUserAvatar } from '../features/auth/files-user-avatars';
import {
  formatAccessTierLabel,
  formatGrantSourceLabel,
  formatUserDisplayName,
  isOpaqueEnterpriseLogin,
} from '../features/preview/permission-labels';

const SUBJECT_TYPE_OPTIONS: Array<{ value: FileGrantSubjectType; label: string }> = [
  { value: 'user', label: '个人同事' },
  { value: 'dept', label: '部门全体成员' },
  { value: 'dept_lead', label: '部门负责人' },
  { value: 'project_role', label: '项目 / 专业角色' },
  { value: 'role', label: '平台组织角色' },
];

const ACCESS_TIER_OPTIONS: Array<{ value: FileAccessTier; label: string }> = [
  { value: 'full', label: '完全访问（可预览与下载原件）' },
  { value: 'download_watermarked', label: '下载留痕（预览与下载均带水印）' },
  { value: 'preview_only', label: '仅在线预览（禁止下载·带水印）' },
  { value: 'preview_only_timed', label: '限时仅预览（到期自动失效·带水印）' },
];

const INLINE_GRANT_TIER_OPTIONS: Array<{ value: FileAccessTier; label: string }> = [
  { value: 'full', label: '完全访问' },
  { value: 'download_watermarked', label: '下载带水印' },
  { value: 'preview_only', label: '仅预览·带水印' },
  { value: 'preview_only_timed', label: '限时仅预览（7天）' },
];

const EXPIRY_PRESET_OPTIONS = [
  { value: '24', label: '24 小时后到期' },
  { value: '168', label: '7 天后到期' },
  { value: '720', label: '30 天后到期' },
];

export function FileSharingDialog({ node, onClose }: { node: FileNode; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [subjectType, setSubjectType] = useState<FileGrantSubjectType>('user');
  const [selected, setSelected] = useState('');
  const [customSubjectId, setCustomSubjectId] = useState('');
  const [accessTier, setAccessTier] = useState<FileAccessTier>('download_watermarked');
  const [allowReshare, setAllowReshare] = useState(false);
  const [expiryHours, setExpiryHours] = useState('168');
  const [pinCurrentVersion, setPinCurrentVersion] = useState(false);
  const [sharing, setSharing] = useState<FileSharing>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchFileSharing(node.id, query, controller.signal)
        .then((data) => {
          if (controller.signal.aborted) return;
          setSharing(data);
          setError('');
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          setError(err instanceof Error ? err.message : '读取共享权限失败');
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, query ? 200 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [node.id, query, revision]);

  const save = async (action: () => Promise<void>) => {
    setSaving(true);
    setError('');
    try {
      await action();
      setSelected('');
      setCustomSubjectId('');
      setLoading(true);
      setRevision((current) => current + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : '更新共享权限失败');
    } finally {
      setSaving(false);
    }
  };

  const principalOptions = (sharing?.principals ?? []).filter((p) => p.subjectType === subjectType);
  const effectiveSubjectId =
    subjectType === 'user' ? selected : selected || customSubjectId.trim();

  const grant = (event: FormEvent) => {
    event.preventDefault();
    if (!effectiveSubjectId) return;
    const expiresAt =
      accessTier === 'preview_only_timed'
        ? new Date(Date.now() + Number(expiryHours) * 3_600_000).toISOString()
        : null;
    void save(() =>
      shareNode(node.id, {
        ...(subjectType === 'user' ? { recipientId: effectiveSubjectId } : {}),
        subjectType,
        subjectId: effectiveSubjectId,
        permission: 'read',
        accessTier,
        pinCurrentVersion: node.kind === 'file' ? pinCurrentVersion : false,
        allowReshare: accessTier === 'full' ? allowReshare : false,
        ...(expiresAt ? { expiresAt } : {}),
      })
    );
  };

  const allGrants = sharing?.allGrants?.length
    ? sharing.allGrants
    : (sharing?.grants ?? []).map((g) => ({
        id: g.id,
        resourceId: node.id,
        versionId: g.versionId ?? null,
        versionNumber: null,
        subjectType: g.subjectType ?? ('user' as const),
        subjectId: g.subjectId ?? g.login,
        subjectLabel: g.login,
        actions: ['preview', 'download'] as ('preview' | 'download')[],
        accessTier: g.accessTier ?? ('full' as const),
        watermark: g.watermark ?? false,
        sourceType: g.sourceType ?? ('share' as const),
        sourceId: g.sourceId ?? 'manual',
        sourceSeq: null,
        projectId: null,
        grantedByUserId: '00000000-0000-0000-0000-000000000000',
        grantedByLogin: g.sharedBy,
        grantedByDisplayName: g.sharedByDisplayName,
        grantedAt: g.createdAt,
        expiresAt: g.expiresAt ?? null,
        revokedAt: null,
        active: g.active,
      }));
  const canEditByGrantId = new Map(
    (sharing?.grants ?? []).map((g) => [g.id, g.canRevoke ?? true])
  );

  const changeGrantTier = (grantId: string, nextTier: FileAccessTier) => {
    const expiresAt =
      nextTier === 'preview_only_timed'
        ? new Date(Date.now() + 7 * 24 * 3_600_000).toISOString()
        : null;
    void save(() =>
      updateNodeShare(node.id, grantId, {
        accessTier: nextTier,
        ...(nextTier === 'full' ? { allowReshare: true } : { allowReshare: false }),
        expiresAt,
      })
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>共享与授权</DialogTitle>
          <DialogDescription className="truncate">{node.name}</DialogDescription>
        </DialogHeader>
        <FeedbackModal
          open={Boolean(error)}
          resetKey={error}
          tone="error"
          title="共享与授权操作失败"
          message={error}
          onDismiss={() => setError('')}
        />
        {loading && (
          <p role="status" className="text-control text-muted-foreground">
            正在查询共享权限…
          </p>
        )}
        {sharing && (
          <div className="space-y-3">
            {sharing.policy?.noExternalShare && (
              <div className="rounded-lg border border-border bg-secondary/40 px-3 py-2 text-caption text-muted-foreground">
                当前资源已开启<strong>禁止外发</strong>约束，仅允许向所属项目或部门内部成员授权。
              </div>
            )}
            <form onSubmit={grant} className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <SelectControl
                  label="授权对象类型"
                  value={subjectType}
                  disabled={loading || saving}
                  onChange={(val) => {
                    setSubjectType(val as FileGrantSubjectType);
                    setSelected('');
                    setCustomSubjectId('');
                  }}
                  options={SUBJECT_TYPE_OPTIONS}
                />
                <SelectControl
                  label="访问权限档位"
                  value={accessTier}
                  disabled={loading || saving}
                  onChange={(val) => {
                    const nextTier = val as FileAccessTier;
                    setAccessTier(nextTier);
                    setAllowReshare(nextTier === 'full');
                  }}
                  options={ACCESS_TIER_OPTIONS}
                />
              </div>

              {subjectType === 'user' ? (
                <>
                  <Input
                    type="search"
                    aria-label="搜索同事"
                    maxLength={80}
                    placeholder="按姓名或登录名搜索"
                    value={query}
                    onChange={(event) => {
                      setQuery(event.target.value);
                      setSelected('');
                      setLoading(true);
                      setError('');
                    }}
                  />
                  <div className="flex gap-2">
                    <SelectControl
                      label="共享接收人"
                      value={selected}
                      disabled={loading || saving}
                      className="min-w-0 flex-1"
                      onChange={setSelected}
                      options={[
                        {
                          value: '',
                          label: sharing.recipients.length ? '选择接收人' : '没有符合条件的同事',
                        },
                        ...sharing.recipients.map((user) => ({
                          value: user.id,
                          label: isOpaqueEnterpriseLogin(user.login)
                            ? formatUserDisplayName(user.displayName, user.login)
                            : `${user.displayName}（${user.login}）`,
                        })),
                      ]}
                    />
                    <Button type="submit" disabled={!effectiveSubjectId || loading || saving}>
                      授予访问权限
                    </Button>
                  </div>
                </>
              ) : (
                <div className="space-y-2">
                  {principalOptions.length > 0 && (
                    <SelectControl
                      label="已同步组织 / 项目主体"
                      value={selected}
                      disabled={loading || saving}
                      onChange={(val) => {
                        setSelected(val);
                        if (val) setCustomSubjectId('');
                      }}
                      options={[
                        { value: '', label: '选择主体（或在下方输入主体标识）' },
                        ...principalOptions.map((opt) => ({
                          value: opt.subjectId,
                          label: opt.label,
                        })),
                      ]}
                    />
                  )}
                  <div className="flex gap-2">
                    <Input
                      aria-label="主体标识"
                      placeholder={
                        subjectType === 'project_role'
                          ? '例如 proj-id#member 或 proj-id#discipline:水工'
                          : '输入部门或角色 ID'
                      }
                      value={customSubjectId}
                      disabled={loading || saving}
                      onChange={(e) => {
                        setCustomSubjectId(e.target.value);
                        if (e.target.value.trim()) setSelected('');
                      }}
                      className="min-w-0 flex-1"
                    />
                    <Button type="submit" disabled={!effectiveSubjectId || loading || saving}>
                      授予访问权限
                    </Button>
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-caption">
                {node.kind === 'file' && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-muted-foreground">
                    <Switch
                      checked={pinCurrentVersion}
                      disabled={loading || saving}
                      onCheckedChange={setPinCurrentVersion}
                    />
                    固定当前版本 V{node.version}（后续升版不自动可见）
                  </label>
                )}
                {accessTier === 'full' && (
                  <label className="inline-flex cursor-pointer items-center gap-2 text-muted-foreground">
                    <Switch
                      checked={allowReshare}
                      disabled={loading || saving}
                      onCheckedChange={setAllowReshare}
                    />
                    允许被分享人继续转发或共享
                  </label>
                )}
                {accessTier === 'preview_only_timed' && (
                  <SelectControl
                    label="有效期限"
                    value={expiryHours}
                    disabled={loading || saving}
                    className="w-40"
                    onChange={setExpiryHours}
                    options={EXPIRY_PRESET_OPTIONS}
                  />
                )}
              </div>
            </form>

            {allGrants.length > 0 && (
              <div className="space-y-1.5 border-t border-border pt-2.5">
                <div className="text-caption font-medium text-muted-foreground">
                  当前生效授权记录（{allGrants.length}）
                </div>
                <ScrollArea className="max-h-56">
                  <ul aria-label="共享授权" className="divide-y">
                    {allGrants.map((item) => {
                      const canManageItem =
                        Boolean(sharing.canManageAllGrants) ||
                        (canEditByGrantId.get(item.id) ?? true);
                      return (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-control"
                        >
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {item.subjectType === 'user' && (
                                <FilesUserAvatar
                                  userId={item.subjectId}
                                  displayName={formatUserDisplayName(item.subjectLabel, item.subjectId, item.subjectLabel || item.subjectId)}
                                  size="xs"
                                />
                              )}
                              <span className="truncate font-medium">
                                {formatUserDisplayName(item.subjectLabel, item.subjectId, item.subjectLabel || item.subjectId)}
                              </span>
                              <ToneBadge tone="neutral">
                                {formatGrantSourceLabel(item.sourceType) ?? '共享'}
                              </ToneBadge>
                              {!canManageItem && item.accessTier !== 'full' && (
                                <ToneBadge tone="warning">
                                  {formatAccessTierLabel(item.accessTier)}
                                </ToneBadge>
                              )}
                              {item.versionNumber && (
                                <ToneBadge tone="brand">固定 V{item.versionNumber}</ToneBadge>
                              )}
                            </div>
                            <div className="truncate text-caption text-muted-foreground">
                              {formatUserDisplayName(item.grantedByDisplayName, item.grantedByLogin)} 授予
                              {item.expiresAt
                                ? ` · 到期 ${new Date(item.expiresAt).toLocaleDateString('zh-CN')}`
                                : ''}
                            </div>
                          </div>
                          {canManageItem && (
                            <div className="flex shrink-0 items-center gap-1.5">
                              <SelectControl
                                label={`变更 ${item.subjectLabel || item.subjectId} 的访问权限`}
                                width="compact"
                                controlSize="xs"
                                value={item.accessTier}
                                disabled={loading || saving}
                                onChange={(val) =>
                                  changeGrantTier(item.id, val as FileAccessTier)
                                }
                                options={INLINE_GRANT_TIER_OPTIONS}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                disabled={loading || saving}
                                aria-label={`撤销 ${item.subjectLabel || item.subjectId} 的共享`}
                                onClick={() => void save(() => revokeNodeShare(node.id, item.id))}
                              >
                                撤销
                              </Button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </ScrollArea>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
