import React, { useEffect, useState } from 'react';
import type { ConversationKind, ResolvedBusinessResource } from '@swhi/system-contracts';
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@swhi/system-ui';
import { searchResources } from './api';

export interface NewConversationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUserId: string | null;
  onConfirm: (input: {
    kind: ConversationKind;
    title: string;
    memberUserIds: string[];
  }) => void;
}

export function NewConversationDialog({
  open,
  onOpenChange,
  currentUserId,
  onConfirm,
}: NewConversationDialogProps) {
  const [kind, setKind] = useState<'direct' | 'group'>('direct');
  const [title, setTitle] = useState('');
  const [userQuery, setUserQuery] = useState('');
  const [candidates, setCandidates] = useState<ResolvedBusinessResource[]>([]);
  const [selectedUsers, setSelectedUsers] = useState<ResolvedBusinessResource[]>([]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void searchResources({ query: userQuery.trim(), types: ['user'], limit: 20 })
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

  const handleConfirm = () => {
    if (!canSubmit) return;
    const finalTitle =
      kind === 'direct' ? selectedUsers[0]!.title : title.trim();
    onConfirm({
      kind,
      title: finalTitle,
      memberUserIds: selectedUsers.map((u) => u.ref.id),
    });
    setTitle('');
    setUserQuery('');
    setSelectedUsers([]);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>发起聊天</DialogTitle>
          <DialogDescription>选择协作成员发起单聊或专业群聊</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant={kind === 'direct' ? 'default' : 'outline'}
              onClick={() => {
                setKind('direct');
                setSelectedUsers((prev) => prev.slice(0, 1));
              }}
            >
              单聊
            </Button>
            <Button
              type="button"
              size="sm"
              variant={kind === 'group' ? 'default' : 'outline'}
              onClick={() => setKind('group')}
            >
              群聊
            </Button>
          </div>

          {kind === 'group' ? (
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="群聊名称（如：水工地质协调群）"
            />
          ) : null}

          <Input
            value={userQuery}
            onChange={(e) => setUserQuery(e.target.value)}
            placeholder="搜索人员姓名或登录名..."
          />

          {selectedUsers.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {selectedUsers.map((u) => (
                <Badge key={u.ref.id} variant="secondary" className="text-xs">
                  {u.title}
                </Badge>
              ))}
            </div>
          ) : null}

          <div className="max-h-44 overflow-y-auto rounded-md border border-border p-1 space-y-0.5">
            {candidates.length === 0 ? (
              <div className="py-4 text-center text-xs text-muted-foreground">暂无可选人员</div>
            ) : (
              candidates.map((u) => {
                const picked = selectedUsers.some((s) => s.ref.id === u.ref.id);
                return (
                  <button
                    key={u.ref.id}
                    type="button"
                    onClick={() => toggleUser(u)}
                    className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                      picked ? 'bg-accent text-accent-foreground font-medium' : 'hover:bg-muted'
                    }`}
                  >
                    <span>{u.title}</span>
                    <span className="text-muted-foreground">{u.subtitle}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={handleConfirm} disabled={!canSubmit}>
            创建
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
          <DialogDescription>任务将自动关联原消息、所属项目及已提及的协作资源</DialogDescription>
        </DialogHeader>
        <div className="py-2">
          <Input
            value={taskTitle}
            onChange={(e) => onTaskTitleChange(e.target.value)}
            placeholder="任务标题"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={onConfirm} disabled={!taskTitle.trim()}>
            创建任务
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
