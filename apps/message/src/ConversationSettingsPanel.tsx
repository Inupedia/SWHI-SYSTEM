import React, { useEffect, useState } from 'react';
import type {
  ConversationNotifyLevel,
  ConversationSummary,
  UpdateConversationInfoInput,
  UpdateConversationMemberSettingsInput,
} from '@swhi/system-contracts';
import {
  Button,
  Input,
  ScrollArea,
  SegmentedControl,
  SettingsGroup,
  SettingsRow,
  Switch,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui';
import { Bot, ShieldAlert, Terminal } from '@swhi/system-ui/icons';

const NOTIFY_OPTIONS: ReadonlyArray<{ value: ConversationNotifyLevel; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'mentions', label: '仅@我' },
  { value: 'none', label: '免打扰' },
];

export interface ConversationSettingsContentProps {
  conversation: ConversationSummary;
  isOwner: boolean;
  onUpdateSettings: (patch: UpdateConversationMemberSettingsInput) => Promise<void> | void;
  onUpdateInfo: (patch: UpdateConversationInfoInput) => Promise<boolean> | boolean;
}

export function ConversationSettingsContent({
  conversation,
  isOwner,
  onUpdateSettings,
  onUpdateInfo,
}: ConversationSettingsContentProps) {
  const [titleDraft, setTitleDraft] = useState(conversation.title);
  const [announcementDraft, setAnnouncementDraft] = useState(conversation.announcement ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setTitleDraft(conversation.title);
    setAnnouncementDraft(conversation.announcement ?? '');
  }, [conversation.id, conversation.title, conversation.announcement]);

  const isGroup = conversation.kind !== 'direct';
  const infoDirty =
    titleDraft.trim() !== conversation.title ||
    announcementDraft.trim() !== (conversation.announcement ?? '').trim();

  const handleSaveInfo = async () => {
    if (!isOwner || !infoDirty || !titleDraft.trim()) return;
    setSaving(true);
    try {
      await onUpdateInfo({
        title: titleDraft.trim(),
        announcement: announcementDraft.trim() ? announcementDraft.trim() : null,
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <ScrollArea className="flex-1 px-4 py-4">
      <div className="space-y-5">
        <SettingsGroup title="会话偏好">
          <SettingsRow
            label="置顶会话"
            control={
              <Switch
                aria-label="置顶会话"
                checked={Boolean(conversation.pinnedAt)}
                onCheckedChange={(checked) => void onUpdateSettings({ pinned: checked })}
              />
            }
          />
          <SettingsRow
            label="归档会话"
            hint="从主列表收起，可在侧栏底部或 Spotlight 中查看"
            control={
              <Switch
                aria-label="归档会话"
                checked={Boolean(conversation.archivedAt)}
                onCheckedChange={(checked) => void onUpdateSettings({ archived: checked })}
              />
            }
          />
          <div className="space-y-2 px-4 py-3">
            <div className="text-control font-medium text-foreground">消息提醒</div>
            <SegmentedControl
              size="xs"
              fullWidth
              ariaLabel="消息提醒方式"
              value={conversation.notifyLevel ?? 'all'}
              onValueChange={(val) => void onUpdateSettings({ notifyLevel: val })}
              options={NOTIFY_OPTIONS}
            />
          </div>
        </SettingsGroup>

        {isGroup ? (
          <SettingsGroup title="群聊信息">
            <div className="space-y-3 p-4">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-control font-medium text-foreground">群名称</span>
                  {!isOwner ? <ToneBadge tone="neutral">仅群主可改</ToneBadge> : null}
                </div>
                <Input
                  size="sm"
                  value={titleDraft}
                  disabled={!isOwner}
                  maxLength={160}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  placeholder="输入群名称"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-control font-medium text-foreground">群公告</span>
                  <span className="text-caption text-muted-foreground tabular">
                    {announcementDraft.length}/1000
                  </span>
                </div>
                <Textarea
                  rows={4}
                  value={announcementDraft}
                  disabled={!isOwner}
                  maxLength={1000}
                  onChange={(e) => setAnnouncementDraft(e.target.value)}
                  placeholder={isOwner ? '发布群公告，所有成员置顶可见' : '暂无群公告'}
                />
              </div>

              {isOwner ? (
                <div className="flex justify-end gap-2 pt-1">
                  {conversation.announcement ? (
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={saving}
                      onClick={() => {
                        setAnnouncementDraft('');
                        void onUpdateInfo({ announcement: null });
                      }}
                    >
                      清空公告
                    </Button>
                  ) : null}
                  <Button
                    size="xs"
                    disabled={saving || !infoDirty || !titleDraft.trim()}
                    onClick={() => void handleSaveInfo()}
                  >
                    {saving ? '保存中...' : '保存修改'}
                  </Button>
                </div>
              ) : null}
            </div>
          </SettingsGroup>
        ) : null}
      </div>
    </ScrollArea>
  );
}

export function AgentReservedPanelContent() {
  return (
    <ScrollArea className="flex-1 px-4 py-4">
      <div className="space-y-4">
        <div className="surface-frame flex items-start gap-3 p-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
            <Bot className="size-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-control font-semibold text-foreground">会话智能体协同</span>
              <ToneBadge tone="neutral">即将开放</ToneBadge>
            </div>
            <p className="text-supporting text-muted-foreground">
              当前会话已预留智能体成员、流式消息与工具审批协议，待独立智能体服务启用后开放接入。
            </p>
          </div>
        </div>

        <SettingsGroup title="预留协同槽位">
          <SettingsRow
            label="@智能体 入群响应"
            hint="作为受控成员参与群聊上下文"
            control={<Switch aria-label="智能体入群响应" checked={false} disabled />}
          />
          <SettingsRow
            label="工具调用卡片"
            hint="展示检索与工程资源查询记录"
            control={
              <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
                <Terminal className="size-3.5" />
                已就绪
              </span>
            }
          />
          <SettingsRow
            label="人工审批门禁"
            hint="关键写操作须经成员确认执行"
            control={
              <span className="inline-flex items-center gap-1 text-caption text-muted-foreground">
                <ShieldAlert className="size-3.5" />
                已就绪
              </span>
            }
          />
        </SettingsGroup>
      </div>
    </ScrollArea>
  );
}
