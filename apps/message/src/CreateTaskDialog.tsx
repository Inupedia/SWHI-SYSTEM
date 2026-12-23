import React, { useEffect, useState } from 'react';
import type { CollaborationTaskPriority } from '@swhi/system-contracts';
import {
  Button,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  UserAvatar,
} from '@swhi/system-ui';
import type { ConversationMemberItem } from './api';
import { getAvatarToneClass } from './chat-format';

export interface CreateChatTaskPayload {
  title: string;
  priority: CollaborationTaskPriority;
  assigneeUserId?: string;
  dueAt?: string;
}

export interface CreateTaskDialogProps {
  open: boolean;
  mode: 'from-message' | 'slash-todo';
  initialTitle?: string;
  initialAssigneeUserId?: string;
  members: readonly ConversationMemberItem[];
  onOpenChange: (open: boolean) => void;
  onConfirm: (payload: CreateChatTaskPayload) => Promise<boolean> | boolean;
}

const UNASSIGNED_VALUE = '__unassigned__';

const PRIORITY_OPTIONS: ReadonlyArray<{ value: CollaborationTaskPriority; label: string }> = [
  { value: 'low', label: '低' },
  { value: 'normal', label: '普通' },
  { value: 'high', label: '高' },
  { value: 'urgent', label: '紧急' },
];

function dateStringToDueAtIso(dateStr: string): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!m) return undefined;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 18, 0, 0, 0);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export function CreateTaskDialog({
  open,
  mode,
  initialTitle = '',
  initialAssigneeUserId,
  members,
  onOpenChange,
  onConfirm,
}: CreateTaskDialogProps) {
  const [title, setTitle] = useState(initialTitle);
  const [priority, setPriority] = useState<CollaborationTaskPriority>('normal');
  const [assignee, setAssignee] = useState<string>(initialAssigneeUserId ?? UNASSIGNED_VALUE);
  const [dueDate, setDueDate] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(initialTitle);
    setPriority('normal');
    setAssignee(initialAssigneeUserId ?? UNASSIGNED_VALUE);
    setDueDate('');
    setSubmitting(false);
  }, [open, initialTitle, initialAssigneeUserId]);

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = title.trim();
    if (!trimmed || submitting) return;
    setSubmitting(true);
    try {
      const dueAt = dueDate ? dateStringToDueAtIso(dueDate) : undefined;
      const ok = await onConfirm({
        title: trimmed.slice(0, 200),
        priority,
        ...(assignee !== UNASSIGNED_VALUE ? { assigneeUserId: assignee } : {}),
        ...(dueAt ? { dueAt } : {}),
      });
      if (ok) {
        onOpenChange(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const isSlash = mode === 'slash-todo';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isSlash ? '新建待办任务' : '消息转为协作任务'}</DialogTitle>
          <DialogDescription>
            {isSlash
              ? '将在当前会话发送待办消息，并同步创建协作任务加入待办列表'
              : '将自动关联原消息、提及资源与附件'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="chat-task-title">任务标题</Label>
            <Input
              id="chat-task-title"
              autoFocus
              maxLength={200}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="输入任务标题，例如：核对3号隧洞变更图纸"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="chat-task-priority">优先级</Label>
              <Select
                value={priority}
                onValueChange={(v) => setPriority(v as CollaborationTaskPriority)}
              >
                <SelectTrigger id="chat-task-priority" aria-label="优先级">
                  <SelectValue placeholder="选择优先级" />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITY_OPTIONS.map((opt) => (
                    <SelectItem key={opt.value} value={opt.value}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="chat-task-due">截止日期</Label>
              <DatePicker
                id="chat-task-due"
                aria-label="截止日期"
                value={dueDate}
                onChange={setDueDate}
              />
            </div>
          </div>

          {members.length > 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="chat-task-assignee">负责人</Label>
              <Select value={assignee} onValueChange={setAssignee}>
                <SelectTrigger id="chat-task-assignee" aria-label="负责人">
                  <SelectValue placeholder="未指派（仅自己跟进）" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={UNASSIGNED_VALUE}>未指派（仅自己跟进）</SelectItem>
                  {members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>
                      <span className="inline-flex items-center gap-2">
                        <UserAvatar
                          avatar={m.avatar}
                          displayName={m.displayName}
                          seed={m.userId || m.displayName}
                          size="xs"
                          toneClassName={getAvatarToneClass(m.userId)}
                          decorative
                        />
                        <span>{m.displayName}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}

          <DialogFooter className="pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              取消
            </Button>
            <Button type="submit" size="sm" disabled={!title.trim() || submitting}>
              {submitting ? '创建中...' : isSlash ? '发送并创建待办' : '创建任务'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
