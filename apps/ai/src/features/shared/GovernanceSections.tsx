import { useState } from 'react';
import type {
  AiSkillReferenceFile,
  AiVersionSnapshotItem,
} from '@swhi/system-contracts';
import {
  Button,
  IconButton,
  Input,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui';
import {
  Check,
  Copy,
  Download,
  History,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from '@swhi/system-ui/icons';

export function ReadOnlyCloneBanner(props: {
  message: string;
  cloneLabel?: string;
  cloneTestId?: string;
  onClone?: () => void;
  onExport?: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-border/85 bg-muted/30 px-3.5 py-2.5">
      <span className="text-caption text-muted-foreground">{props.message}</span>
      <div className="flex items-center gap-1.5">
        {props.onExport ? (
          <Button type="button" size="xs" variant="outline" onClick={props.onExport}>
            <Download className="size-3.5" aria-hidden="true" />
            导出 SKILL.md
          </Button>
        ) : null}
        {props.onClone ? (
          <Button
            type="button"
            size="xs"
            data-testid={props.cloneTestId}
            onClick={props.onClone}
          >
            <Copy className="size-3.5" aria-hidden="true" />
            {props.cloneLabel ?? '复制为自定义'}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function PromotionReviewBanner(props: {
  ownerLogin: string | null;
  targetLabel: string;
  approveTestId: string;
  saving: boolean;
  onDecide: (decision: 'approve' | 'reject') => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-warning/35 bg-warning/10 px-3.5 py-2.5">
      <span className="text-caption text-foreground">
        申请人 <span className="font-medium">{props.ownerLogin ?? '员工'}</span> 申请将该个人
        {props.targetLabel}升级发布为全组织可用。
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          type="button"
          size="xs"
          variant="outline"
          disabled={props.saving}
          onClick={() => props.onDecide('reject')}
        >
          <X className="size-3.5" aria-hidden="true" />
          驳回
        </Button>
        <Button
          type="button"
          size="xs"
          data-testid={props.approveTestId}
          disabled={props.saving}
          onClick={() => props.onDecide('approve')}
        >
          <Check className="size-3.5" aria-hidden="true" />
          批准发布组织级
        </Button>
      </div>
    </div>
  );
}

export function VersionHistorySection(props: {
  versions: readonly AiVersionSnapshotItem[];
  currentVersion: number;
  canRollback: boolean;
  saving: boolean;
  onRollback?: (version: number) => void;
}) {
  if (props.versions.length === 0) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-control font-medium text-foreground">
        <History className="size-4 text-muted-foreground" aria-hidden="true" />
        <span>不可变版本快照（共 {props.versions.length} 版）</span>
      </div>
      <div className="space-y-1.5">
        {props.versions.slice(0, 6).map((ver) => (
          <div
            key={ver.version}
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border/75 bg-muted/20 px-3 py-1.5 text-caption"
          >
            <div className="min-w-0">
              <span className="font-medium text-foreground">
                v{ver.version} · {ver.summary}
              </span>
              <span className="ml-2 font-mono text-muted-foreground">
                #{ver.contentSha256.slice(0, 8)}
              </span>
            </div>
            {props.canRollback &&
            props.onRollback &&
            ver.version !== props.currentVersion ? (
              <Button
                type="button"
                size="xs"
                variant="outline"
                disabled={props.saving}
                onClick={() => props.onRollback?.(ver.version)}
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                回滚至此版
              </Button>
            ) : ver.version === props.currentVersion ? (
              <ToneBadge tone="brand">当前生效</ToneBadge>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export function SkillReferencesEditor(props: {
  references: readonly AiSkillReferenceFile[];
  readOnly: boolean;
  onChange: (next: AiSkillReferenceFile[]) => void;
}) {
  const [newPath, setNewPath] = useState('');

  const handleAdd = () => {
    const cleaned = newPath.trim().replace(/^\/+/, '');
    if (!cleaned || cleaned.includes('..')) return;
    if (props.references.some((r) => r.path === cleaned)) return;
    props.onChange([...props.references, { path: cleaned, content: '' }]);
    setNewPath('');
  };

  return (
    <div className="space-y-3">
      <div>
        <div className="text-control font-medium text-foreground">
          附带受控参考资料（references/*）
        </div>
        <div className="text-caption text-muted-foreground">
          运行期按任务锁定版本通过受控协议按需读取，不暴露宿主机目录（本期暂不执行用户脚本）。
        </div>
      </div>

      {!props.readOnly ? (
        <div className="flex items-center gap-2">
          <Input
            value={newPath}
            placeholder="输入相对文件名，如 sl319-checklist.md"
            onChange={(e) => setNewPath(e.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="shrink-0"
            onClick={handleAdd}
          >
            <Plus className="size-4" aria-hidden="true" />
            添加资料
          </Button>
        </div>
      ) : null}

      {props.references.map((ref, idx) => (
        <div
          key={ref.path}
          className="space-y-2 rounded-lg border border-border/80 bg-muted/15 p-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-caption font-medium text-foreground">
              references/{ref.path}
            </span>
            {!props.readOnly ? (
              <IconButton
                type="button"
                size="xs"
                variant="ghost"
                aria-label={`移除参考资料 ${ref.path}`}
                onClick={() =>
                  props.onChange(props.references.filter((_, i) => i !== idx))
                }
              >
                <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
              </IconButton>
            ) : null}
          </div>
          <Textarea
            rows={4}
            value={ref.content}
            disabled={props.readOnly}
            placeholder="填写规范条文对照表、参数阈值或校审清单文本…"
            onChange={(e) => {
              const next = [...props.references];
              next[idx] = { path: ref.path, content: e.target.value };
              props.onChange(next);
            }}
          />
        </div>
      ))}
    </div>
  );
}
