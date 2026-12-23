import React from 'react';
import type {
  ConversationKind,
  ConversationSummary,
  FileAccessTier,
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
import { CreateTaskDialog, type CreateChatTaskPayload } from './CreateTaskDialog';
import { ForwardMessagesDialog } from './ForwardMessagesDialog';
import { GlobalSearchDialog } from './GlobalSearchDialog';
import { KeyboardShortcutsDialog } from './KeyboardShortcutsDialog';
import { NewConversationDialog } from './MessageDialogs';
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
  onConfirmForward: (
    targetConversationIds: string[],
    comment?: string,
    grantOptions?: { attachmentAccessTier?: FileAccessTier; attachmentExpiresAt?: string }
  ) => Promise<boolean>;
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
  onConvertToTask: (msg: MessageItem, payload: CreateChatTaskPayload) => Promise<string | null>;
  onCreateTodoMessage: (
    payload: CreateChatTaskPayload,
    opts?: { assigneeLabel?: string; clearDraft?: boolean }
  ) => Promise<{ messageId: string; taskId: string } | null>;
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
  onCreateTodoMessage,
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
        open={ui.pickerKind === 'task'}
        onOpenChange={(open) => { if (!open) ui.closeResourcePicker(); }}
        allowedTypes={['task']}
        initialType="task"
        title="引用任务"
        description="搜索并插入协作任务或生产任务引用"
        projectId={activeConv?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={(item) => {
          editorRef.current?.insertResource(item.ref);
          editorRef.current?.focus();
        }}
      />
      <ResourcePickerDialog
        open={ui.pickerKind === 'project'}
        onOpenChange={(open) => { if (!open) ui.closeResourcePicker(); }}
        allowedTypes={['project']}
        initialType="project"
        title="引用项目"
        description="搜索并插入工程项目引用"
        projectId={activeConv?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={(item) => {
          editorRef.current?.insertResource(item.ref);
          editorRef.current?.focus();
        }}
      />
      <ResourcePickerDialog
        open={ui.pickerKind === 'app'}
        onOpenChange={(open) => { if (!open) ui.closeResourcePicker(); }}
        allowedTypes={['app']}
        initialType="app"
        title="引用应用"
        description="搜索并插入系统应用快捷引用"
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
      <CreateTaskDialog
        open={Boolean(ui.taskDialogState)}
        mode={ui.taskDialogState?.mode ?? 'from-message'}
        initialTitle={ui.taskDialogState?.initialTitle ?? ''}
        initialAssigneeUserId={ui.taskDialogState?.initialAssigneeUserId}
        members={activeConv ? (membersByConv[activeConv.id] ?? []) : []}
        onOpenChange={(open) => {
          if (!open) ui.closeTaskDialog();
        }}
        onConfirm={async (payload) => {
          const state = ui.taskDialogState;
          if (!state) return false;
          if (state.mode === 'from-message') {
            const taskId = await onConvertToTask(state.sourceMsg, payload);
            if (!taskId) return false;
            ui.setRightPane({ kind: 'task', taskId, sourceMessageId: state.sourceMsg.id });
            return true;
          }
          const members = activeConv ? (membersByConv[activeConv.id] ?? []) : [];
          const assigneeLabel = payload.assigneeUserId
            ? members.find((m) => m.userId === payload.assigneeUserId)?.displayName
            : undefined;
          const result = await onCreateTodoMessage(payload, {
            assigneeLabel,
            clearDraft: Boolean(state.initialTitle || state.initialAssigneeUserId),
          });
          if (!result) return false;
          if (state.initialTitle || state.initialAssigneeUserId) {
            editorRef.current?.loadSegments([]);
          }
          ui.setRightPane({ kind: 'task', taskId: result.taskId, sourceMessageId: result.messageId });
          return true;
        }}
      />
    </>
  );
}
