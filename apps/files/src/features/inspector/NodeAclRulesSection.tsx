import { useMemo, useState, type FormEvent } from 'react';
import type {
  FileAclAction,
  FileAclPrincipalType,
} from '@swhi/system-contracts';
import {
  Button,
  Input,
  notify,
  SelectControl,
  Switch,
  ToneBadge,
} from '@swhi/system-ui';
import { Trash2 } from '@swhi/system-ui/icons';
import {
  updateNodeAcl,
  type AclPrincipalsResponse,
  type NodeAclResponse,
} from '../../api';

const PRINCIPAL_TYPE_OPTIONS: Array<{ value: FileAclPrincipalType; label: string }> = [
  { value: 'user', label: '个人账号 / 员工' },
  { value: 'dept', label: '部门全体成员' },
  { value: 'dept_lead', label: '部门负责人' },
  { value: 'org_role', label: '平台与企业角色' },
  { value: 'project_role', label: '项目 / 专业角色' },
];

const PRINCIPAL_TYPE_LABELS: Record<FileAclPrincipalType, string> = {
  user: '个人',
  role: '平台角色',
  dept: '部门',
  dept_lead: '部门负责人',
  org_role: '组织角色',
  project_role: '项目角色',
};

const ACL_PRESET_OPTIONS = [
  { value: 'subadmin', label: '子目录管理员（全权自主读写 + 管理下级子目录权限）' },
  { value: 'write', label: '专业读写（浏览/预览/下载 + 上传/新建/编辑/删除/分享）' },
  { value: 'read', label: '标准只读（browse + preview + download）' },
  { value: 'preview_only', label: '仅在线预览（browse + preview）' },
  { value: 'deny_download', label: '显式拒绝下载（deny download）' },
  { value: 'deny_browse', label: '显式禁止访问（对特定人员隐藏该子目录）' },
];

const CUSTOM_CANDIDATE_VALUE = '__custom__';

function actionsForPreset(preset: string): { effect: 'allow' | 'deny'; actions: FileAclAction[] } {
  switch (preset) {
    case 'subadmin':
      return {
        effect: 'allow',
        actions: [
          'browse',
          'preview',
          'download',
          'upload',
          'edit',
          'delete',
          'share',
          'submit',
          'manage',
        ],
      };
    case 'preview_only':
      return { effect: 'allow', actions: ['browse', 'preview'] };
    case 'write':
      return {
        effect: 'allow',
        actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'share', 'submit'],
      };
    case 'deny_download':
      return { effect: 'deny', actions: ['download'] };
    case 'deny_browse':
      return { effect: 'deny', actions: ['browse', 'preview', 'download'] };
    case 'read':
    default:
      return { effect: 'allow', actions: ['browse', 'preview', 'download'] };
  }
}

export interface EditableAclEntry {
  principalType: FileAclPrincipalType;
  principalId: string;
  principalLabel?: string;
  effect: 'allow' | 'deny';
  actions: FileAclAction[];
  inherit: boolean;
}

export function NodeAclRulesSection({
  nodeId,
  aclInherit,
  entries,
  candidates,
  saving,
  onAclInheritChange,
  onEntriesChange,
  onSavingChange,
  onAclUpdated,
}: {
  nodeId: string;
  aclInherit: boolean;
  entries: EditableAclEntry[];
  candidates: AclPrincipalsResponse | null;
  saving: boolean;
  onAclInheritChange: (next: boolean) => void;
  onEntriesChange: (next: EditableAclEntry[]) => void;
  onSavingChange: (next: boolean) => void;
  onAclUpdated: (updated: NodeAclResponse) => Promise<void>;
}) {
  const [newPrincipalType, setNewPrincipalType] = useState<FileAclPrincipalType>('user');
  const [selectedCandidate, setSelectedCandidate] = useState<string>(CUSTOM_CANDIDATE_VALUE);
  const [newPrincipalId, setNewPrincipalId] = useState('');
  const [newPreset, setNewPreset] = useState('write');

  const candidateOptions = useMemo(() => {
    const base = [{ value: CUSTOM_CANDIDATE_VALUE, label: '手动输入账号 / 标识…' }];
    if (!candidates) return base;
    if (newPrincipalType === 'user') {
      return [
        ...base,
        ...candidates.users.map((u) => {
          const handle = u.enterpriseLogin || u.login;
          return {
            value: u.id,
            label: `${u.displayName}${handle ? ` (@${handle})` : ''}`,
          };
        }),
      ];
    }
    if (newPrincipalType === 'dept' || newPrincipalType === 'dept_lead') {
      return [
        ...base,
        ...candidates.departments.map((d) => ({ value: d.deptId, label: d.name })),
      ];
    }
    if (newPrincipalType === 'org_role') {
      return [
        ...base,
        ...candidates.roles.map((r) => ({ value: r.roleId, label: r.label })),
      ];
    }
    return [
      ...base,
      ...candidates.projectRoles.map((p) => ({ value: p.principalId, label: p.label })),
    ];
  }, [candidates, newPrincipalType]);

  const handleAddAclRule = (e: FormEvent) => {
    e.preventDefault();
    const pid = newPrincipalId.trim();
    if (!pid) return;
    const { effect, actions } = actionsForPreset(newPreset);
    const matchedOpt = candidateOptions.find(
      (opt) => opt.value !== CUSTOM_CANDIDATE_VALUE && opt.value === pid
    );
    onEntriesChange([
      ...entries.filter(
        (item) =>
          !(
            item.principalType === newPrincipalType &&
            item.principalId === pid &&
            item.effect === effect
          )
      ),
      {
        principalType: newPrincipalType,
        principalId: pid,
        principalLabel: matchedOpt?.label,
        effect,
        actions,
        inherit: true,
      },
    ]);
    setSelectedCandidate(CUSTOM_CANDIDATE_VALUE);
    setNewPrincipalId('');
  };

  const handleSaveAcl = async () => {
    onSavingChange(true);
    try {
      const updated = await updateNodeAcl(nodeId, {
        aclInherit,
        entries: entries.map(({ principalType, principalId, effect, actions, inherit }) => ({
          principalType,
          principalId,
          effect,
          actions,
          inherit,
        })),
      });
      notify.success('目录权限规则已保存并实时生效');
      await onAclUpdated(updated);
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '保存目录权限规则失败');
    } finally {
      onSavingChange(false);
    }
  };

  const placeholderForType =
    newPrincipalType === 'user'
      ? '输入企业账号（如 zhouyu）或用户 ID'
      : newPrincipalType === 'dept' || newPrincipalType === 'dept_lead'
        ? '输入部门 ID（或从左侧下拉选择部门）'
        : newPrincipalType === 'org_role'
          ? '如 datahub_member / employee'
          : '如 XM20260004#discipline:水工';

  return (
    <section className="space-y-2.5 border-t border-border pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="text-control font-semibold text-foreground">
            子目录独立权限规则（个人 / 部门 / 企业角色 / 项目专业）
          </span>
          <p className="text-caption text-muted-foreground">
            关闭「继承父级目录权限」可将当前子目录设为独立隔离专区（如数据中台），未列入规则的人员在项目空间中自动隐藏此目录。
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-caption text-foreground">
          <Switch
            checked={aclInherit}
            disabled={saving}
            onCheckedChange={onAclInheritChange}
          />
          继承父级目录权限
        </label>
      </div>

      <form
        onSubmit={handleAddAclRule}
        className="space-y-2 rounded-xl border border-border/70 bg-surface-secondary/30 p-3"
      >
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <SelectControl
            label="授权主体类型"
            value={newPrincipalType}
            disabled={saving}
            onChange={(next) => {
              setNewPrincipalType(next as FileAclPrincipalType);
              setSelectedCandidate(CUSTOM_CANDIDATE_VALUE);
              setNewPrincipalId('');
            }}
            options={PRINCIPAL_TYPE_OPTIONS}
          />
          <SelectControl
            label="权限预设模板"
            value={newPreset}
            disabled={saving}
            onChange={setNewPreset}
            options={ACL_PRESET_OPTIONS}
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <SelectControl
            label="从通讯录 / 组织列表选择"
            value={selectedCandidate}
            disabled={saving}
            onChange={(val) => {
              setSelectedCandidate(val);
              setNewPrincipalId(val === CUSTOM_CANDIDATE_VALUE ? '' : val);
            }}
            options={candidateOptions}
          />
          <Input
            aria-label="权限主体标识"
            placeholder={placeholderForType}
            value={newPrincipalId}
            disabled={saving}
            onChange={(e) => {
              setNewPrincipalId(e.target.value);
              setSelectedCandidate(CUSTOM_CANDIDATE_VALUE);
            }}
          />
          <Button type="submit" variant="outline" disabled={!newPrincipalId.trim() || saving}>
            添加规则
          </Button>
        </div>
      </form>

      {entries.length > 0 ? (
        <ul className="divide-y rounded-lg border border-border px-3">
          {entries.map((entry, idx) => (
            <li
              key={`${entry.principalType}:${entry.principalId}:${entry.effect}:${idx}`}
              className="flex items-center justify-between gap-2 py-2 text-caption"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <ToneBadge tone={entry.effect === 'deny' ? 'danger' : 'brand'}>
                    {entry.effect === 'deny' ? '显式拒绝' : '允许'}
                  </ToneBadge>
                  <span className="font-medium text-foreground">
                    [{PRINCIPAL_TYPE_LABELS[entry.principalType]}]{' '}
                    {entry.principalLabel || entry.principalId}
                  </span>
                  {entry.principalLabel && entry.principalLabel !== entry.principalId && (
                    <span className="font-mono text-muted-foreground">({entry.principalId})</span>
                  )}
                </div>
                <div className="text-muted-foreground">
                  动作：{entry.actions.join(', ')}
                  {entry.inherit ? ' · 向下级子目录生效' : ' · 仅当前节点'}
                </div>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label="移除规则"
                onClick={() => onEntriesChange(entries.filter((_, i) => i !== idx))}
              >
                <Trash2 className="size-3.5 text-danger" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-caption text-muted-foreground">
          {aclInherit
            ? '当前节点未设置额外规则，将按父级目录与所属空间基线生效。'
            : '当前节点已关闭父级继承且暂无允许规则，仅空间管理员与平台管理员可见。'}
        </p>
      )}

      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          disabled={saving}
          data-testid="btn-save-node-acl"
          onClick={() => void handleSaveAcl()}
        >
          保存目录权限规则
        </Button>
      </div>
    </section>
  );
}
