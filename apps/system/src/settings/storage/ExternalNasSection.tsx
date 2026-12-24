import React, { useState } from 'react';
import type { PlatformSdk } from '@swhi/api-client/platform';
import type {
  AdminNasLocation,
  AdminNasLocationProtocol,
  StorageConnectionTestResult,
  UpsertAdminNasLocationInput,
} from '@swhi/system-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FeedbackModal,
  IconButton,
  Input,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  ToneBadge,
  messageOf,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import { Edit3, HardDrive, Play, Plus, Server, Trash2 } from '@swhi/system-ui/icons';
import { formatStorageBytes, renderStorageStatusBadge } from './storage-format';

export interface ExternalNasSectionProps {
  sdk: PlatformSdk;
  locations: AdminNasLocation[];
  onChanged: () => Promise<void>;
}

interface NasFormState {
  editingId: string | null;
  name: string;
  description: string;
  protocol: AdminNasLocationProtocol;
  enabled: boolean;
  sortOrder: number;
  baseUrl: string;
  host: string;
  port: string;
  share: string;
  basePath: string;
  defaultDomain: string;
  testUsername: string;
  testPassword: string;
}

const EMPTY_FORM: NasFormState = {
  editingId: null,
  name: '',
  description: '',
  protocol: 'synology',
  enabled: true,
  sortOrder: 50,
  baseUrl: 'http://',
  host: '',
  port: '445',
  share: '',
  basePath: '',
  defaultDomain: '',
  testUsername: '',
  testPassword: '',
};

export const ExternalNasSection: React.FC<ExternalNasSectionProps> = ({
  sdk,
  locations,
  onChanged,
}) => {
  const confirm = useConfirm();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [form, setForm] = useState<NasFormState>(EMPTY_FORM);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    nonce: number;
    result: StorageConnectionTestResult;
  } | null>(null);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setTestFeedback(null);
    setDialogOpen(true);
  };

  const openEdit = (loc: AdminNasLocation) => {
    setForm({
      editingId: loc.id,
      name: loc.name,
      description: loc.description ?? '',
      protocol: loc.protocol,
      enabled: loc.enabled,
      sortOrder: loc.sortOrder,
      baseUrl: loc.baseUrl ?? 'http://',
      host: loc.host ?? '',
      port: String(loc.port ?? 445),
      share: loc.share ?? '',
      basePath: loc.basePath ?? '',
      defaultDomain: loc.defaultDomain ?? '',
      testUsername: '',
      testPassword: '',
    });
    setTestFeedback(null);
    setDialogOpen(true);
  };

  const toUpsertPayload = (overrideEnabled?: boolean): UpsertAdminNasLocationInput => {
    const enabled = overrideEnabled ?? form.enabled;
    if (form.protocol === 'synology') {
      return {
        name: form.name.trim(),
        description: form.description.trim(),
        protocol: 'synology',
        baseUrl: form.baseUrl.trim(),
        enabled,
        sortOrder: form.sortOrder,
      };
    }
    return {
      name: form.name.trim(),
      description: form.description.trim(),
      protocol: 'smb',
      host: form.host.trim(),
      port: Number(form.port) || 445,
      share: form.share.trim(),
      basePath: form.basePath.trim(),
      authMode: 'per_user',
      defaultDomain: form.defaultDomain.trim(),
      enabled,
      sortOrder: form.sortOrder,
    };
  };

  const handleTest = async () => {
    setTesting(true);
    setTestFeedback(null);
    try {
      const hasTestCreds = form.testUsername.trim().length > 0 && form.testPassword.length > 0;
      const res = await sdk.admin.testAdminNasLocation({
        location: toUpsertPayload(),
        ...(hasTestCreds
          ? {
              credentials: {
                username: form.testUsername.trim(),
                password: form.testPassword,
                ...(form.defaultDomain.trim() ? { domain: form.defaultDomain.trim() } : {}),
              },
            }
          : {}),
      });
      setTestFeedback({ nonce: Date.now(), result: res });
    } catch (err) {
      setTestFeedback({
        nonce: Date.now(),
        result: { ok: false, status: 'offline', message: messageOf(err, 'NAS 连通性探测失败') },
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      notify.error('请填写 NAS 显示名称');
      return;
    }
    setSaving(true);
    try {
      const body = toUpsertPayload();
      if (form.editingId) {
        await sdk.admin.updateAdminNasLocation({ path: { locationId: form.editingId }, body });
        notify.success(`已更新外部 NAS「${body.name}」`);
      } else {
        await sdk.admin.createAdminNasLocation(body);
        notify.success(`已添加外部 NAS「${body.name}」，员工可在文件中心登录访问`);
      }
      setDialogOpen(false);
      await onChanged();
    } catch (err) {
      notify.error(messageOf(err, '保存外部 NAS 配置失败'));
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (loc: AdminNasLocation, nextEnabled: boolean) => {
    try {
      const body: UpsertAdminNasLocationInput =
        loc.protocol === 'synology'
          ? {
              name: loc.name,
              description: loc.description,
              protocol: 'synology',
              baseUrl: loc.baseUrl ?? '',
              enabled: nextEnabled,
              sortOrder: loc.sortOrder,
            }
          : {
              name: loc.name,
              description: loc.description,
              protocol: 'smb',
              host: loc.host ?? '',
              port: loc.port ?? 445,
              share: loc.share ?? '',
              basePath: loc.basePath,
              authMode: loc.authMode,
              defaultDomain: loc.defaultDomain,
              enabled: nextEnabled,
              sortOrder: loc.sortOrder,
            };
      await sdk.admin.updateAdminNasLocation({ path: { locationId: loc.id }, body });
      notify.success(`${loc.name} 已${nextEnabled ? '启用' : '停用'}`);
      await onChanged();
    } catch (err) {
      notify.error(messageOf(err, '更新 NAS 启用状态失败'));
    }
  };

  const handleDelete = async (loc: AdminNasLocation) => {
    const ok = await confirm({
      title: `移除外部 NAS「${loc.name}」？`,
      description: '仅从 SWHI 文件中心移除该连接入口与已缓存的绑定凭据，不会删除 NAS 服务器上的任何原始文件。',
      confirmLabel: '确认移除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await sdk.admin.deleteAdminNasLocation({ locationId: loc.id });
      notify.success(`已移除外部 NAS「${loc.name}」`);
      await onChanged();
    } catch (err) {
      notify.error(messageOf(err, '移除外部 NAS 失败'));
    }
  };

  return (
    <>
      <SettingsGroup title="外部 NAS 共享存储" description="管理员配置地址，员工在「文件」中心使用各自的 NAS 账号登录。">
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3">
          <span className="min-w-0 flex-[1_1_16rem] text-caption text-muted-foreground">
            支持群晖 Synology DSM (FileStation) 与通用 SMB 共享；系统不存公共明文密码，按员工各自 NAS 账号权限只读浏览、预览与下载。
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openCreate}
            data-testid="btn-add-nas-location"
          >
            <Plus size={14} aria-hidden="true" />
            添加 NAS 服务器
          </Button>
        </div>

        {locations.length === 0 ? (
          <div className="px-3 py-4 text-caption text-muted-foreground">
            暂未配置外部 NAS 服务器。点击「添加 NAS 服务器」即可接入院内群晖或 SMB 共享卷。
          </div>
        ) : (
          locations.map((loc) => {
            const endpointText =
              loc.protocol === 'synology'
                ? loc.baseUrl ?? '—'
                : `\\\\${loc.host ?? ''}\\${loc.share ?? ''}${loc.basePath ? `\\${loc.basePath}` : ''}`;
            return (
              <SettingsRow
                key={loc.id}
                label={loc.name}
                hint={`${loc.protocol === 'synology' ? '群晖 DSM' : 'SMB 共享'} · ${endpointText}${loc.description ? ` · ${loc.description}` : ''} · 已绑定 ${loc.connectedUsers ?? 0} 人`}
                control={
                  <div className="flex flex-wrap items-center gap-2">
                    <ToneBadge tone="neutral">只读按用户登录</ToneBadge>
                    {loc.enabled ? (
                      renderStorageStatusBadge(loc.status)
                    ) : (
                      <ToneBadge tone="neutral">已停用</ToneBadge>
                    )}
                    <div className="flex shrink-0 items-center gap-2">
                      <Switch
                        aria-label={`启用 ${loc.name}`}
                        checked={loc.enabled}
                        onCheckedChange={(checked) => void handleToggleEnabled(loc, checked)}
                      />
                      <IconButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openEdit(loc)}
                        aria-label={`编辑 ${loc.name}`}
                      >
                        <Edit3 size={14} aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleDelete(loc)}
                        aria-label={`移除 ${loc.name}`}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </IconButton>
                    </div>
                  </div>
                }
              />
            );
          })
        )}
      </SettingsGroup>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="@container/nas max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Server size={16} aria-hidden="true" />
              {form.editingId ? '编辑外部 NAS 服务器' : '添加外部 NAS 服务器'}
            </DialogTitle>
            <DialogDescription>
              保存后，该存储位置将出现在「文件」应用左侧导航栏，员工点击后输入各自的 NAS 账号密码即可访问。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1">
              <span className="text-caption font-medium text-foreground">接入协议</span>
              <SegmentedControl
                ariaLabel="NAS 接入协议"
                fullWidth
                value={form.protocol}
                onValueChange={(val) => {
                  setForm((prev) => ({ ...prev, protocol: val }));
                  setTestFeedback(null);
                }}
                options={[
                  { value: 'synology', label: '群晖 DSM (FileStation)' },
                  { value: 'smb', label: '通用 SMB 共享' },
                ]}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 @[24rem]/nas:grid-cols-2">
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">显示名称</span>
                <Input
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="例如：BIM 中心 NAS"
                />
              </label>
              <label className="space-y-1">
                <span className="text-caption font-medium text-foreground">备注说明（可选）</span>
                <Input
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="例如：BIM 工程模型与成果库"
                />
              </label>
            </div>

            {form.protocol === 'synology' ? (
              <label className="block space-y-1">
                <span className="text-caption font-medium text-foreground">群晖 DSM WebAPI 地址</span>
                <Input
                  value={form.baseUrl}
                  onChange={(e) => setForm((p) => ({ ...p, baseUrl: e.target.value }))}
                  placeholder="http://10.20.148.86:5000"
                />
              </label>
            ) : (
              <div className="grid grid-cols-1 gap-3 @[24rem]/nas:grid-cols-3">
                <label className="space-y-1 @[24rem]/nas:col-span-2">
                  <span className="text-caption font-medium text-foreground">服务器 IP / 主机名</span>
                  <Input
                    value={form.host}
                    onChange={(e) => setForm((p) => ({ ...p, host: e.target.value }))}
                    placeholder="10.20.148.86"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-caption font-medium text-foreground">端口</span>
                  <Input
                    value={form.port}
                    onChange={(e) => setForm((p) => ({ ...p, port: e.target.value }))}
                    placeholder="445"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-caption font-medium text-foreground">共享卷名 (Share)</span>
                  <Input
                    value={form.share}
                    onChange={(e) => setForm((p) => ({ ...p, share: e.target.value }))}
                    placeholder="BIM工程项目01"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-caption font-medium text-foreground">子目录（可选）</span>
                  <Input
                    value={form.basePath}
                    onChange={(e) => setForm((p) => ({ ...p, basePath: e.target.value }))}
                    placeholder="留空访问整个共享"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-caption font-medium text-foreground">默认域（可选）</span>
                  <Input
                    value={form.defaultDomain}
                    onChange={(e) => setForm((p) => ({ ...p, defaultDomain: e.target.value }))}
                    placeholder="WORKGROUP"
                  />
                </label>
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-border/70 bg-surface-secondary/35 p-3">
              <div className="flex items-center gap-1.5 text-caption font-medium text-foreground">
                <HardDrive size={13} aria-hidden="true" />
                可选：输入测试账号当次验证登录与容量（系统不会保存该密码）
              </div>
              <div className="grid grid-cols-1 gap-2.5 @[24rem]/nas:grid-cols-2">
                <Input
                  value={form.testUsername}
                  onChange={(e) => setForm((p) => ({ ...p, testUsername: e.target.value }))}
                  placeholder="测试账号（可留空仅测网络）"
                />
                <Input
                  type="password"
                  value={form.testPassword}
                  onChange={(e) => setForm((p) => ({ ...p, testPassword: e.target.value }))}
                  placeholder="测试密码（验证后即丢弃）"
                />
              </div>
            </div>

            <FeedbackModal
              open={Boolean(testFeedback)}
              resetKey={testFeedback?.nonce}
              tone={testFeedback?.result.ok ? 'success' : 'error'}
              title={testFeedback?.result.ok ? 'NAS 连通性测试通过' : 'NAS 连通性测试失败'}
              message={testFeedback?.result.message ?? ''}
              details={
                testFeedback?.result.capacityBytes !== undefined
                  ? `可用容量：${formatStorageBytes(testFeedback.result.availableBytes)} / 总计 ${formatStorageBytes(testFeedback.result.capacityBytes)}`
                  : undefined
              }
              testId="storage-nas-test-dialog"
              onDismiss={() => setTestFeedback(null)}
            />
          </div>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={testing || saving}
              onClick={() => void handleTest()}
            >
              <Play size={13} aria-hidden="true" />
              {testing ? '测试中…' : '测试连接'}
            </Button>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={saving}
                onClick={() => setDialogOpen(false)}
              >
                取消
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={saving || testing}
                onClick={() => void handleSave()}
              >
                {saving ? '保存中…' : '保存 NAS 配置'}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};
