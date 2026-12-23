import React, { useEffect, useMemo, useState } from 'react';
import type {
  ConversationKind,
  ConversationSummary,
  ResolvedBusinessResource,
} from '@swhi/system-contracts';
import {
  Button,
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PeoplePicker,
  Skeleton,
} from '@swhi/system-ui';
import { AlertCircle, FolderKanban, RefreshCw } from '@swhi/system-ui/icons';
import { searchResourcesWithStatus } from './api';
import type { NewConversationDialogMode } from './messageSpotlight';

export interface NewConversationDialogProps {
  open: boolean;
  mode?: NewConversationDialogMode;
  onOpenChange: (open: boolean) => void;
  currentUserId: string | null;
  conversations?: readonly ConversationSummary[];
  onOpenExistingDirect?: (conversationId: string) => void;
  onConfirm: (input: {
    kind: ConversationKind;
    title: string;
    projectId?: string;
    memberUserIds: string[];
  }) => Promise<boolean> | boolean;
}

function buildDefaultGroupTitle(
  users: readonly ResolvedBusinessResource[],
  project?: ResolvedBusinessResource | null
): string {
  if (project?.title.trim()) {
    return `${project.title.trim()}协同群`;
  }
  const names = users.slice(0, 3).map((u) => u.title.trim()).filter(Boolean);
  if (names.length === 0) return '新建群聊';
  if (users.length <= 3) return names.join('、');
  return `${names.slice(0, 2).join('、')}等 ${users.length} 人`;
}

function ProjectAssociationCombobox({
  active,
  selectedProject,
  onSelectProject,
}: {
  active: boolean;
  selectedProject: ResolvedBusinessResource | null;
  onSelectProject: (project: ResolvedBusinessResource | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<ResolvedBusinessResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  useEffect(() => {
    if (!active) {
      setQuery('');
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      void searchResourcesWithStatus({ query: query.trim(), types: ['project'], limit: 20 })
        .then((res) => {
          if (!cancelled) setItems(res.items);
        })
        .catch((err: unknown) => {
          if (!cancelled) {
            setItems([]);
            setError(err instanceof Error && err.message ? err.message : '无法加载项目列表');
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, query, retryNonce]);

  return (
    <Combobox<ResolvedBusinessResource>
      items={items}
      value={selectedProject}
      inputValue={selectedProject ? selectedProject.title : query}
      onInputValueChange={(nextVal) => {
        setQuery(nextVal);
        if (selectedProject && nextVal !== selectedProject.title) {
          onSelectProject(null);
        }
      }}
      onValueChange={(next) => {
        onSelectProject(next ?? null);
        if (next) setQuery(next.title);
      }}
      itemToStringLabel={(item) => item?.title ?? ''}
      itemToStringValue={(item) => item?.ref.id ?? ''}
      isItemEqualToValue={(a, b) => a?.ref.id === b?.ref.id}
      filter={null}
    >
      <ComboboxInput
        placeholder="关联工程项目（选填，搜索项目名称或编号）"
        aria-label="关联工程项目"
        showClear={Boolean(selectedProject || query)}
      />
      <ComboboxContent>
        {loading && items.length === 0 ? (
          <div className="space-y-1 p-2">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-4/5" />
          </div>
        ) : error ? (
          <div className="flex flex-col items-center gap-2 px-3 py-4 text-center">
            <div className="flex items-center gap-1.5 text-caption text-destructive">
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setRetryNonce((n) => n + 1)}
            >
              <RefreshCw className="mr-1 size-3" aria-hidden="true" />
              重试
            </Button>
          </div>
        ) : (
          <>
            <ComboboxEmpty>
              {query.trim() ? `未找到匹配「${query.trim()}」的项目` : '暂无可关联项目'}
            </ComboboxEmpty>
            <ComboboxList>
              {(project: ResolvedBusinessResource) => (
                <ComboboxItem key={project.ref.id} value={project}>
                  <FolderKanban className="size-4 shrink-0 text-info" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-control font-medium text-foreground">
                      {project.title}
                    </p>
                    {project.subtitle ? (
                      <p className="truncate text-caption text-muted-foreground">
                        {project.subtitle}
                      </p>
                    ) : null}
                  </div>
                </ComboboxItem>
              )}
            </ComboboxList>
          </>
        )}
      </ComboboxContent>
    </Combobox>
  );
}

export function NewConversationDialog({
  open,
  mode = 'default',
  onOpenChange,
  currentUserId,
  conversations = [],
  onOpenExistingDirect,
  onConfirm,
}: NewConversationDialogProps) {
  const [selectedUsers, setSelectedUsers] = useState<ResolvedBusinessResource[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [selectedProject, setSelectedProject] = useState<ResolvedBusinessResource | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setSelectedUsers([]);
      setGroupTitle('');
      setSelectedProject(null);
      setSubmitting(false);
    }
  }, [open]);

  const isProjectMode = mode === 'project';
  const isGroup = isProjectMode || selectedUsers.length >= 2;
  const resolvedKind: ConversationKind = isProjectMode
    ? 'project'
    : selectedUsers.length >= 2
      ? 'group'
      : 'direct';

  const existingDirect = useMemo(() => {
    if (isProjectMode || selectedUsers.length !== 1) return null;
    const peerId = selectedUsers[0]!.ref.id;
    return conversations.find((c) => c.kind === 'direct' && c.peerUserId === peerId) ?? null;
  }, [conversations, isProjectMode, selectedUsers]);

  const excludeIds = useMemo(
    () => (currentUserId ? [currentUserId] : undefined),
    [currentUserId]
  );

  const canSubmit = selectedUsers.length >= 1;

  const handleConfirm = async () => {
    if (!canSubmit || submitting) return;
    if (existingDirect && onOpenExistingDirect) {
      onOpenExistingDirect(existingDirect.id);
      onOpenChange(false);
      return;
    }

    const finalTitle =
      resolvedKind === 'direct'
        ? selectedUsers[0]!.title
        : groupTitle.trim() || buildDefaultGroupTitle(selectedUsers, selectedProject);
    const resolvedProjectId = isProjectMode
      ? (selectedProject?.ref.projectId ?? selectedProject?.ref.id) || undefined
      : undefined;

    setSubmitting(true);
    try {
      const ok = await onConfirm({
        kind: resolvedKind,
        title: finalTitle,
        ...(resolvedProjectId ? { projectId: resolvedProjectId } : {}),
        memberUserIds: selectedUsers.map((u) => u.ref.id),
      });
      if (ok) {
        onOpenChange(false);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const footerStatus =
    selectedUsers.length === 0
      ? isProjectMode
        ? '选择项目成员'
        : '选 1 人私聊，多人自动建群'
      : resolvedKind === 'direct'
        ? existingDirect
          ? '已有私聊，将直接进入'
          : '私聊'
        : `已选 ${selectedUsers.length} 人 · ${isProjectMode ? '项目群' : '群聊'}`;

  const submitLabel = submitting
    ? '创建中…'
    : isProjectMode
      ? '创建项目群'
      : selectedUsers.length === 1
        ? existingDirect
          ? '进入私聊'
          : '开始私聊'
        : selectedUsers.length >= 2
          ? `创建群聊 (${selectedUsers.length})`
          : '开始聊天';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent scrollable={false} className="max-w-lg gap-0 p-0 sm:p-0">
        <DialogHeader className="px-5 pb-3 pt-5">
          <DialogTitle>{isProjectMode ? '创建项目群' : '发起聊天'}</DialogTitle>
          <DialogDescription className="sr-only">
            {isProjectMode
              ? '选择关联项目与成员创建项目群'
              : '选择 1 位联系人发起私聊，选择多位联系人自动创建群聊'}
          </DialogDescription>
        </DialogHeader>

        <PeoplePicker
          active={open}
          autoFocus
          selected={selectedUsers}
          onSelectedChange={setSelectedUsers}
          onSearch={searchResourcesWithStatus}
          excludeIds={excludeIds}
          limit={50}
          placeholder="搜索姓名、部门或账号…"
          selectedPlaceholder="继续添加联系人…"
          inputContainerClassName="px-5 pb-3.5"
          listClassName="min-h-[220px] max-h-[360px]"
          headerSlot={
            isGroup ? (
              <div className="space-y-2">
                {isProjectMode ? (
                  <ProjectAssociationCombobox
                    active={open && isProjectMode}
                    selectedProject={selectedProject}
                    onSelectProject={(project) => {
                      setSelectedProject(project);
                      if (project && !groupTitle.trim()) {
                        setGroupTitle(`${project.title}协同群`);
                      }
                    }}
                  />
                ) : null}
                <Input
                  value={groupTitle}
                  maxLength={160}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder={
                    isProjectMode
                      ? '项目群名称（选填）'
                      : '群聊名称（选填，默认按成员自动命名）'
                  }
                  aria-label="群聊名称"
                />
              </div>
            ) : null
          }
        />

        <div className="flex items-center justify-between gap-3 border-t border-border/75 bg-card px-5 py-3.5">
          <span className="truncate text-caption text-muted-foreground tabular">
            {footerStatus}
          </span>
          <div className="flex shrink-0 items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              取消
            </Button>
            <Button
              size="sm"
              onClick={() => void handleConfirm()}
              disabled={!canSubmit || submitting}
            >
              {submitLabel}
            </Button>
          </div>
        </div>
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
        <div className="py-1">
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
