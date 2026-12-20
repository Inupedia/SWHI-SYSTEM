import React from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
} from '@swhi/system-ui';

export interface NewConversationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  projectId: string;
  onTitleChange: (value: string) => void;
  onProjectIdChange: (value: string) => void;
  onConfirm: () => void;
}

export function NewConversationDialog({
  open,
  onOpenChange,
  title,
  projectId,
  onTitleChange,
  onProjectIdChange,
  onConfirm,
}: NewConversationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>新建协作会话</DialogTitle>
          <DialogDescription>创建专业协调群或项目协作频道</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Input
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            placeholder="会话名称（如：水工地质协调群）"
          />
          <Input
            value={projectId}
            onChange={(e) => onProjectIdChange(e.target.value)}
            placeholder="关联项目 ID（可选，如：proj-ydjm）"
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            取消
          </Button>
          <Button onClick={onConfirm} disabled={!title.trim()}>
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
          <DialogDescription>任务将自动关联原消息及已提及的协作资源</DialogDescription>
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
