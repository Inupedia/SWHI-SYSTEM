import React from 'react';
import type {
  ConversationKind,
  ConversationSummary,
  FileRef,
  GlobalMessageSearchHit,
  MessageItem,
  UpdateConversationInfoInput,
  UpdateConversationMemberSettingsInput,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import { ResourcePickerDialog } from '@swhi/system-ui';
import { searchResources, type ConversationMemberItem } from './api';
import { AssetsHubDialog } from './AssetsHubDialog';
import { ConversationSettingsDialog } from './ConversationSettingsDialog';
import { ForwardMessagesDialog } from './ForwardMessagesDialog';
import { GlobalSearchDialog } from './GlobalSearchDialog';
import { KeyboardShortcutsDialog } from './KeyboardShortcutsDialog';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import type { useMessageUiOverlays } from './useMessageUiOverlays';

export interface MessageUtilityModalsProps {
  editorRef: React.RefObject<RichMessageEditorHandle | null>;
  ui: ReturnType<typeof useMessageUiOverlays>;
  activeConv: ConversationSummary | null;
  conversations: ConversationSummary[];
  avatarByUserId?: Readonly<Record<string, UserAvatarSpec | null>>;
  membersByConv: Readonly<Record<string, readonly ConversationMemberItem[]>>;
  currentUserId: string | null;
  forwardTargets: MessageItem[];
  onCloseForwardDialog: () => void;
  onConfirmForward: (targetConversationIds: string[], comment?: string) => Promise<boolean>;
  onSelectConversation: (conversationId: string) => void;
  onCreateConversation: (input: {
    kind: ConversationKind;
    title: string;
    projectId?: string;
    memberUserIds: string[];
  }) => Promise<boolean>;
  onUpdateConversationSettings: (
    conversationId: string,
    patch: UpdateConversationMemberSettingsInput
  ) => Promise<void> | void;
  onUpdateConversationInfo: (
    conversationId: string,
    patch: UpdateConversationInfoInput
  ) => Promise<boolean> | boolean;
  onConvertToTask: (msg: MessageItem, title: string) => Promise<string | null>;
  onSelectSearchHit: (hit: GlobalMessageSearchHit) => void;
  onPreviewFile: (ref: FileRef) => void;
  onOpenApp: (appId: string, route?: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string, seq?: number) => void;
}

export function MessageUtilityModals({
  editorRef,
  ui,
  activeConv,
  conversations,
  avatarByUserId,
  membersByConv,
  currentUserId,
  forwardTargets,
  onCloseForwardDialog,
  onConfirmForward,
  onSelectConversation,
  onCreateConversation,
  onUpdateConversationSettings,
  onUpdateConversationInfo,
  onConvertToTask,
  onSelectSearchHit,
  onPreviewFile,
  onOpenApp,
  onJumpToMessage,
}: MessageUtilityModalsProps) {
  const settingsConversation = ui.settingsConvId
    ? (conversations.find((c) => c.id === ui.settingsConvId) ?? null)
    : null;
  const settingsMembers = ui.settingsConvId ? membersByConv[ui.settingsConvId] : undefined;
  const settingsIsOwner = Boolean(
    settingsConversation &&
      settingsConversation.kind !== 'direct' &&
      settingsMembers?.some((m) => m.userId === currentUserId && m.role === 'owner')
  );

  return (
    <>
      <GlobalSearchDialog
        open={ui.globalSearchState.open}
        initialQuery={ui.globalSearchState.initialQuery}
        onOpenChange={(open) =>
          ui.setGlobalSearchState((prev) => ({
            open,
            initialQuery: open ? prev.initialQuery : '',
          }))
        }
        activeConversation={activeConv}
        onSelectHit={onSelectSearchHit}
      />
      <AssetsHubDialog
        open={ui.assetsHubState.open}
        initialTab={ui.assetsHubState.tab}
        onOpenChange={(open) => ui.setAssetsHubState((prev) => ({ ...prev, open }))}
        activeConversation={activeConv}
        onPreviewFile={onPreviewFile}
        onOpenTask={(taskId, provider, route, sourceMessageId) => {
          if (provider === 'production.management') {
            onOpenApp('production.management', route || '/projects');
          } else {
            ui.setRightPane({ kind: 'task', taskId, sourceMessageId });
          }
        }}
        onJumpToMessage={(cid, mid, seq) => onJumpToMessage(cid, mid, seq)}
      />
      <KeyboardShortcutsDialog open={ui.shortcutsOpen} onOpenChange={ui.setShortcutsOpen} />
      <ConversationSettingsDialog
        open={Boolean(settingsConversation)}
        onOpenChange={(open) => {
          if (!open) ui.closeConversationSettings();
        }}
        conversation={settingsConversation}
        isOwner={settingsIsOwner}
        membersLoaded={settingsMembers !== undefined}
        onUpdateSettings={onUpdateConversationSettings}
        onUpdateInfo={onUpdateConversationInfo}
      />
      <ResourcePickerDialog
        open={ui.pickerOpen}
        onOpenChange={ui.setPickerOpen}
        projectId={activeConv?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={(item) => {
          editorRef.current?.insertResource(item.ref);
          editorRef.current?.focus();
        }}
      />
      <NewConversationDialog
        open={ui.newConvState.open}
        mode={ui.newConvState.mode}
        onOpenChange={(open) =>
          ui.setNewConvState((prev) => ({
            open,
            mode: open ? prev.mode : 'default',
          }))
        }
        currentUserId={currentUserId}
        conversations={conversations}
        onOpenExistingDirect={(cid) => {
          ui.setRightPane(null);
          onSelectConversation(cid);
        }}
        onConfirm={async (input) => {
          const ok = await onCreateConversation(input);
          if (ok) {
            ui.setRightPane(null);
            ui.setNewConvState({ open: false, mode: 'default' });
          }
          return ok;
        }}
      />
      <ForwardMessagesDialog
        open={forwardTargets.length > 0}
        messages={forwardTargets}
        conversations={conversations}
        avatarByUserId={avatarByUserId}
        membersByConv={membersByConv}
        currentUserId={currentUserId}
        onClose={onCloseForwardDialog}
        onConfirm={onConfirmForward}
      />
      <CreateTaskFromMessageDialog
        open={Boolean(ui.taskSourceMsg)}
        onOpenChange={(o) => !o && ui.setTaskSourceMsg(null)}
        taskTitle={ui.taskTitle}
        onTaskTitleChange={ui.setTaskTitle}
        onConfirm={() => {
          if (!ui.taskSourceMsg || !ui.taskTitle.trim()) return;
          void onConvertToTask(ui.taskSourceMsg, ui.taskTitle).then((taskId) => {
            if (taskId) {
              const srcId = ui.taskSourceMsg!.id;
              ui.setTaskSourceMsg(null);
              ui.setTaskTitle('');
              ui.setRightPane({ kind: 'task', taskId, sourceMessageId: srcId });
            }
          });
        }}
      />
    </>
  );
}
