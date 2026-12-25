import type { FormEvent } from 'react';
import type { CreationSummary } from '@swhi/app-factory-contracts';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconButton,
  Input,
  Label,
  Spinner,
} from '@swhi/system-ui';
import { MoreHorizontal, Pencil, Trash2 } from '@swhi/system-ui/icons';

export function CreationActionsMenu({
  creation,
  canDelete,
  triggerClassName,
  onRename,
  onDelete,
}: {
  creation: CreationSummary;
  canDelete: boolean;
  triggerClassName?: string;
  onRename: (creation: CreationSummary) => void;
  onDelete: (creation: CreationSummary) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <IconButton
          type="button"
          variant="ghost"
          size="sm"
          aria-label={`更多操作：${creation.title}`}
          className={triggerClassName}
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </IconButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => onRename(creation)}>
          <Pencil className="size-3.5" aria-hidden="true" />
          重命名
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!canDelete}
          className="text-destructive focus:text-destructive"
          onSelect={() => {
            if (canDelete) onDelete(creation);
          }}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          {canDelete ? '删除记录' : '已安装或运行中不可删除'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function CreationRenameDialog({
  open,
  renaming,
  draft,
  error,
  onOpenChange,
  onDraftChange,
  onSubmit,
}: {
  open: boolean;
  renaming: boolean;
  draft: string;
  error: string | null;
  onOpenChange: (open: boolean) => void;
  onDraftChange: (value: string) => void;
  onSubmit: (event: FormEvent) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && !renaming && onOpenChange(false)}>
      <DialogContent className="max-w-md" hideCloseButton={renaming}>
        <DialogHeader>
          <DialogTitle>重命名应用</DialogTitle>
          <DialogDescription>更新应用在工作台列表中的显示名称。</DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={onSubmit}>
          <div className="space-y-2">
            <Label htmlFor="list-rename-input">应用名称</Label>
            <Input
              id="list-rename-input"
              value={draft}
              maxLength={80}
              disabled={renaming}
              autoFocus
              onChange={(event) => onDraftChange(event.target.value)}
            />
            {error && (
              <p role="alert" className="text-supporting text-destructive">
                {error}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button type="submit" disabled={renaming || !draft.trim()}>
              {renaming && <Spinner aria-hidden="true" />}
              {renaming ? '保存中…' : '保存'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
