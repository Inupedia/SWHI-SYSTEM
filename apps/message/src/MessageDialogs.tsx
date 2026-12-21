import React, { useEffect, useState } from 'react';
import {
  parseUserAvatarSpec,
  type ConversationKind,
  type ResolvedBusinessResource,
} from '@swhi/system-contracts';
import {
  Badge,
  Button,
  cn,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  ScrollArea,
  SearchInput,
  UserAvatar,
} from '@swhi/system-ui';
import { Check, FolderKanban, X } from '@swhi/system-ui/icons';
import { searchResources } from './api';

export interface NewConversationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string | null;
  onConfirm: (input: {
    kind: ConversationKind;
    title: string;
    projectId?: string;
    memberUserIds: string[];
  }) => Promise<boolean> | boolean;
}

const KIND_OPTIONS: Array<{ kind: ConversationKind; label: string }> = [
  { kind: 'direct', label: '私聊' },
  { kind: 'group', label: '群聊' },
  { kind: 'project', label: '项目群' },
  { kind: 'department', label: '部门群' },
];

export function NewConversationDialog({
  open,
  onOpenChange,
  currentUserId,
  onConfirm,
}: NewConversationDialogProps) {
  const [kind, setKind] = useState<ConversationKind>('direct');
  const [title, setTitle] = useState('');
  const [projectQuery, setProjectQuery] = useState('');
  const [selectedProject, setSelectedProject] = useState<ResolvedBusinessResource | null>(null);
  const [projectCandidates, setProjectCandidates] = useState<ResolvedBusinessResource[]>([]);
  const [userQuery, setUserQuery] = useState('');
  const [candidates, setCandidates] = useState<ResolvedBusinessResource[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<ResolvedBusinessResource[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchResources({ query: userQuery.trim(), types: ['user'], limit: 25 })
        .then((list) => {
          if (!cancelled) {
            setCandidates(list.filter((u) => u.ref.id !== currentUserId));
          }
        })
        .catch(() => {
          if (!cancelled) setCandidates([]);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, userQuery, currentUserId]);

  useEffect(() => {
    if (!open || (kind !== 'project' && kind !== 'department')) {
      setProjectCandidates([]);
      return;
    }
    let cancelled = false;
    const targetType = kind === 'project' ? 'project' : 'department';
    const timer = setTimeout(() => {
      void searchResources({ query: projectQuery.trim(), types: [targetType], limit: 8 })
        .then((list) => {
          if (!cancelled) setProjectCandidates(list);
        })
        .catch(() => {
          if (!cancelled) setProjectCandidates([]);
        });
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, kind, projectQuery]);

  const toggleUser = (user: ResolvedBusinessResource) => {
    if (kind === 'direct') {
      setSelectedUsers([user]);
      if (!title.trim()) setTitle(user.title);
      return;
    }
    setSelectedUsers((prev) =>
      prev.some((u) => u.ref.id === user.ref.id)
        ? prev.filter((u) => u.ref.id !== user.ref.id)
        : [...prev, user]
    );
  };

  const canSubmit =
    kind === 'direct'
      ? selectedUsers.length === 1
      : title.trim().length > 0 && selectedUsers.length >= 1;

  const [submitting, setSubmitting] = useState(false);

  const handleConfirm = async () => {
    if (!canSubmit || submitting) return;
    const finalTitle = kind === 'direct' ? selectedUsers[0]!.title : title.trim();
    const resolvedProjectId =
      kind === 'project'
        ? (selectedProject?.ref.projectId ?? selectedProject?.ref.id ?? projectQuery.trim()) || undefined
        : undefined;
    setSubmitting(true);
    try {
      const ok = await onConfirm({
        kind,
        title: finalTitle,
        ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        memberUserIds: selectedUsers.map((u) => u.ref.id),
      });
      if (ok) {
        setTitle('');
        setProjectQuery('');
        setSelectedProject(null);
        setUserQuery('');
        setSelectedUsers([]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const titlePlaceholder =
    kind === 'project'
      ? '项目群名称（如：东江枢纽设计协同群）'
      : kind === 'department'
        ? '部门群名称（如：水工设计一室）'
        : '群聊名称（如：水工地质协调群）';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>发起聊天</DialogTitle>
          <DialogDescription>选择协作成员发起私聊、群聊、项目群或部门群</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1">
            {KIND_OPTIONS.map((opt) => (
              <button
                key={opt.kind}
                type="button"
                onClick={() => {
                  setKind(opt.kind);
                  setSelectedProject(null);
                  setProjectQuery('');
                  if (opt.kind === 'direct') {
                    setSelectedUsers((prev) => prev.slice(0, 1));
                  }
                }}
                className={cn(
                  'rounded-lg py-1.5 text-supporting font-medium transition-all',
                  kind === opt.kind
                    ? 'bg-card text-foreground shadow-soft'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {kind !== 'direct' ? (
            <Input
              size="sm"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={titlePlaceholder}
            />
          ) : null}

          {kind === 'project' || kind === 'department' ? (
            <div className="space-y-1.5">
              {selectedProject ? (
                <div className="flex items-center justify-between rounded-lg border border-border/80 bg-muted/50 px-3 py-1.5 text-supporting">
                  <span className="flex items-center gap-1.5 truncate font-medium">
                    <FolderKanban className="size-3.5 text-primary" />
                    {selectedProject.title}
                  </span>
                  <button
                    type="button"
                    aria-label="取消绑定"
                    onClick={() => setSelectedProject(null)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : (
                <>
                  <SearchInput
                    size="sm"
                    value={projectQuery}
                    onChange={setProjectQuery}
                    onClear={() => setProjectQuery('')}
                    placeholder={
                      kind === 'project'
                        ? '搜索或输入关联项目编号（选填）'
                        : '搜索部门（选填，点击可直接使用部门名称）'
                    }
                  />
                  {projectCandidates.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {projectCandidates.slice(0, 5).map((p) => (
                        <button
                          key={p.ref.id}
                          type="button"
                          onClick={() => {
                            if (kind === 'project') {
                              setSelectedProject(p);
                              if (!title.trim()) setTitle(`${p.title}协同群`);
                            } else {
                              setTitle(p.title);
                            }
                          }}
                          className="rounded-lg border border-border/80 bg-card px-2.5 py-1 text-caption font-medium text-foreground transition-colors hover:bg-accent"
                        >
                          {kind === 'department' ? `使用部门名称：${p.title}` : p.title}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </>
              )}
            </div>
          ) : null}

          <SearchInput
            size="sm"
            value={userQuery}
            onChange={setUserQuery}
            onClear={() => setUserQuery('')}
            placeholder="搜索人员姓名或登录名..."
          />

          {selectedUsers.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedUsers.map((u) => (
                <Badge key={u.ref.id} variant="secondary" className="gap-1 pr-1.5 text-caption">
                  <span>{u.title}</span>
                  <button
                    type="button"
                    aria-label={`移除 ${u.title}`}
                    onClick={() => toggleUser(u)}
                    className="rounded-full p-0.5 hover:bg-muted"
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              ))}
            </div>
          ) : null}

          <ScrollArea className="h-48 rounded-xl border border-border/80 bg-card">
            <div className="p-1.5 space-y-0.5">
              {candidates.length === 0 ? (
                <div className="py-10 text-center text-supporting text-muted-foreground">
                  暂无可选人员
                </div>
              ) : (
                candidates.map((u) => {
                  const picked = selectedUsers.some((s) => s.ref.id === u.ref.id);
                  return (
                    <button
                      key={u.ref.id}
                      type="button"
                      onClick={() => toggleUser(u)}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors',
                        picked ? 'bg-primary/10 text-foreground' : 'hover:bg-muted/70'
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar
                          avatar={parseUserAvatarSpec(u.metadata?.avatar)}
                          displayName={u.title}
                          seed={u.ref.id || u.title}
                          size="sm"
                          toneClassName="bg-muted text-foreground/80"
                          decorative
                        />
                        <div className="min-w-0">
                          <p className="truncate text-supporting font-medium">{u.title}</p>
                          {u.subtitle ? (
                            <p className="truncate text-caption text-muted-foreground">
                              {u.subtitle}
                            </p>
                          ) : null}
                        </div>
                      </div>
                      {picked ? <Check className="size-4 shrink-0 text-primary" /> : null}
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </div>

        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" onClick={() => void handleConfirm()} disabled={!canSubmit || submitting}>
            {submitting ? '创建中...' : '创建'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export interface CreateTaskFromMessageDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  taskTitle: string;
  onTaskTitleChange: (value: string) => void;
  onConfirm: () => void;
}

export function CreateTaskFromMessageDialog({
  open,
  onOpenChange,
  taskTitle,
  onTaskTitleChange,
  onConfirm,
}: CreateTaskFromMessageDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>消息转为协作任务</DialogTitle>
          <DialogDescription>将自动关联原消息、提及资源与附件</DialogDescription>
        </DialogHeader>
        <div className="py-2">
          <Input
            value={taskTitle}
            onChange={(e) => onTaskTitleChange(e.target.value)}
            placeholder="输入任务标题"
          />
        </div>
        <DialogFooter>
          <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button size="sm" onClick={onConfirm} disabled={!taskTitle.trim()}>
            创建任务
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
