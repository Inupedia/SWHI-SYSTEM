import React, { useEffect, useId, useState } from 'react';
import type {
  ConversationNotifyLevel,
  ConversationSummary,
  UpdateConversationInfoInput,
  UpdateConversationMemberSettingsInput,
} from '@swhi/system-contracts';
import {
  Button,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui';
import {
  Archive,
  ArchiveRestore,
  Bell,
  BellOff,
  Pin,
  PinOff,
  SlidersHorizontal,
} from '@swhi/system-ui/icons';
import { CONVERSATION_KIND_LABEL } from './chat-format';

const NOTIFY_OPTIONS: ReadonlyArray<{ value: ConversationNotifyLevel; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'mentions', label: '仅@我' },
  { value: 'none', label: '免打扰' },
];

export interface ConversationContextMenuProps {
  conversation: ConversationSummary;
  onUpdateSettings?: (
    conversationId: string,
    patch: UpdateConversationMemberSettingsInput
  ) => Promise<void> | void;
  onOpenSettings?: (conversationId: string) => void;
  children: React.ReactNode;
}

export function ConversationContextMenu({
  conversation,
  onUpdateSettings,
  onOpenSettings,
  children,
}: ConversationContextMenuProps) {
  if (!onUpdateSettings && !onOpenSettings) {
    return <>{children}</>;
  }

  const isPinned = Boolean(conversation.pinnedAt);
  const isArchived = Boolean(conversation.archivedAt);
  const notifyLevel: ConversationNotifyLevel = conversation.notifyLevel ?? 'all';
  const isMuted = notifyLevel === 'none' || notifyLevel === 'mentions';

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent
        className="w-48"
        data-testid={`conversation-context-menu-${conversation.id}`}
      >
        {onUpdateSettings ? (
          <>
            <ContextMenuItem
              className="gap-2"
              onSelect={() => void onUpdateSettings(conversation.id, { pinned: !isPinned })}
            >
              {isPinned ? (
                <PinOff className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Pin className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
              <span>{isPinned ? '取消置顶' : '置顶会话'}</span>
            </ContextMenuItem>

            <ContextMenuSub>
              <ContextMenuSubTrigger className="gap-2">
                {isMuted ? (
                  <BellOff className="size-4 text-muted-foreground" aria-hidden="true" />
                ) : (
                  <Bell className="size-4 text-muted-foreground" aria-hidden="true" />
                )}
                <span>消息提醒</span>
              </ContextMenuSubTrigger>
              <ContextMenuSubContent className="w-40">
                <ContextMenuRadioGroup
                  value={notifyLevel}
                  onValueChange={(val) =>
                    void onUpdateSettings(conversation.id, {
                      notifyLevel: val as ConversationNotifyLevel,
                    })
                  }
                >
                  <ContextMenuRadioItem value="all">接收全部</ContextMenuRadioItem>
                  <ContextMenuRadioItem value="mentions">仅 @我 时提醒</ContextMenuRadioItem>
                  <ContextMenuRadioItem value="none">免打扰</ContextMenuRadioItem>
                </ContextMenuRadioGroup>
              </ContextMenuSubContent>
            </ContextMenuSub>

            <ContextMenuItem
              className="gap-2"
              onSelect={() => void onUpdateSettings(conversation.id, { archived: !isArchived })}
            >
              {isArchived ? (
                <ArchiveRestore className="size-4 text-muted-foreground" aria-hidden="true" />
              ) : (
                <Archive className="size-4 text-muted-foreground" aria-hidden="true" />
              )}
              <span>{isArchived ? '取消归档' : '归档会话'}</span>
            </ContextMenuItem>
          </>
        ) : null}

        {onUpdateSettings && onOpenSettings ? <ContextMenuSeparator /> : null}

        {onOpenSettings ? (
          <ContextMenuItem
            className="gap-2"
            onSelect={() => onOpenSettings(conversation.id)}
          >
            <SlidersHorizontal className="size-4 text-muted-foreground" aria-hidden="true" />
            <span>会话设置…</span>
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}

export interface ConversationSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversation: ConversationSummary | null;
  isOwner: boolean;
  membersLoaded?: boolean;
  onUpdateSettings: (
    conversationId: string,
    patch: UpdateConversationMemberSettingsInput
  ) => Promise<void> | void;
  onUpdateInfo: (
    conversationId: string,
    patch: UpdateConversationInfoInput
  ) => Promise<boolean> | boolean;
}

export function ConversationSettingsDialog({
  open,
  onOpenChange,
  conversation,
  isOwner,
  membersLoaded = true,
  onUpdateSettings,
  onUpdateInfo,
}: ConversationSettingsDialogProps) {
  const pinSwitchId = useId();
  const archiveSwitchId = useId();
  const [titleDraft, setTitleDraft] = useState('');
  const [announcementDraft, setAnnouncementDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!conversation) return;
    setTitleDraft(conversation.title);
    setAnnouncementDraft(conversation.announcement ?? '');
  }, [conversation, open]);

  if (!conversation) return null;

  const isGroup = conversation.kind !== 'direct';
  const canEditGroupInfo = isGroup && isOwner;
  const infoDirty =
    titleDraft.trim() !== conversation.title ||
    announcementDraft.trim() !== (conversation.announcement ?? '').trim();

  const subtitle = isGroup
    ? `${conversation.title} · ${CONVERSATION_KIND_LABEL[conversation.kind]}${
        conversation.projectId ? ` · ${conversation.projectId}` : ''
      }`
    : `${conversation.title} · 单聊会话`;

  const handleSaveInfo = async () => {
    if (!canEditGroupInfo || !infoDirty || !titleDraft.trim() || saving) return;
    setSaving(true);
    try {
      const ok = await onUpdateInfo(conversation.id, {
        title: titleDraft.trim(),
        announcement: announcementDraft.trim() ? announcementDraft.trim() : null,
      });
      if (ok) onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  const handleClearAnnouncement = async () => {
    if (!canEditGroupInfo || saving) return;
    setSaving(true);
    try {
      const ok = await onUpdateInfo(conversation.id, { announcement: null });
      if (ok) setAnnouncementDraft('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" data-testid="conversation-settings-dialog">
        <DialogHeader>
          <DialogTitle>会话设置</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <SettingsGroup title="会话偏好">
            <SettingsRow
              label="置顶会话"
              htmlFor={pinSwitchId}
              control={
                <Switch
                  id={pinSwitchId}
                  aria-label="置顶会话"
                  checked={Boolean(conversation.pinnedAt)}
                  onCheckedChange={(checked) =>
                    void onUpdateSettings(conversation.id, { pinned: checked })
                  }
                />
              }
            />
            <SettingsRow
              label="归档会话"
              hint="归档后收起至侧栏底部「已归档」"
              htmlFor={archiveSwitchId}
              control={
                <Switch
                  id={archiveSwitchId}
                  aria-label="归档会话"
                  checked={Boolean(conversation.archivedAt)}
                  onCheckedChange={(checked) =>
                    void onUpdateSettings(conversation.id, { archived: checked })
                  }
                />
              }
            />
            <SettingsRow
              label="消息提醒"
              control={
                <SegmentedControl<ConversationNotifyLevel>
                  size="xs"
                  ariaLabel="消息提醒方式"
                  value={conversation.notifyLevel ?? 'all'}
                  onValueChange={(val) =>
                    void onUpdateSettings(conversation.id, { notifyLevel: val })
                  }
                  options={NOTIFY_OPTIONS}
                />
              }
            />
          </SettingsGroup>

          {isGroup ? (
            <SettingsGroup title="群聊信息">
              <div className="space-y-3.5 p-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="conv-settings-group-title"
                      className="text-control font-medium text-foreground"
                    >
                      群名称
                    </label>
                    {membersLoaded && !isOwner ? (
                      <ToneBadge tone="neutral">仅群主可改</ToneBadge>
                    ) : null}
                  </div>
                  <Input
                    id="conv-settings-group-title"
                    size="sm"
                    value={titleDraft}
                    disabled={!canEditGroupInfo}
                    maxLength={160}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    placeholder="输入群名称"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="conv-settings-group-announcement"
                      className="text-control font-medium text-foreground"
                    >
                      群公告
                    </label>
                    <span className="text-caption text-muted-foreground tabular">
                      {announcementDraft.length}/1000
                    </span>
                  </div>
                  <Textarea
                    id="conv-settings-group-announcement"
                    rows={4}
                    value={announcementDraft}
                    disabled={!canEditGroupInfo}
                    maxLength={1000}
                    onChange={(e) => setAnnouncementDraft(e.target.value)}
                    placeholder={
                      canEditGroupInfo ? '发布群公告，所有成员置顶可见' : '暂无群公告'
                    }
                  />
                </div>
              </div>
            </SettingsGroup>
          ) : null}
        </div>

        <DialogFooter>
          {canEditGroupInfo ? (
            <>
              {conversation.announcement ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => void handleClearAnnouncement()}
                  className="sm:mr-auto"
                >
                  清空公告
                </Button>
              ) : null}
              <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
                关闭
              </Button>
              <Button
                size="sm"
                disabled={saving || !infoDirty || !titleDraft.trim()}
                onClick={() => void handleSaveInfo()}
              >
                {saving ? '保存中…' : '保存修改'}
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => onOpenChange(false)}>
              完成
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
