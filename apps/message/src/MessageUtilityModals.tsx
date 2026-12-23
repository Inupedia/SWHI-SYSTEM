import React from 'react';
import type {
  ConversationAssetKind,
  ConversationKind,
  ConversationSummary,
  FileRef,
  GlobalMessageSearchHit,
  MessageItem,
} from '@swhi/system-contracts';
import { ResourcePickerDialog } from '@swhi/system-ui';
import { searchResources } from './api';
import { AssetsHubDialog } from './AssetsHubDialog';
import { ForwardMessagesDialog } from './ForwardMessagesDialog';
import { GlobalSearchDialog } from './GlobalSearchDialog';
import { KeyboardShortcutsDialog } from './KeyboardShortcutsDialog';
import { CreateTaskFromMessageDialog, NewConversationDialog } from './MessageDialogs';
import type { NewConversationDialogMode } from './messageSpotlight';
import type { DisplayMessageItem } from './MessageTimeline';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import type { RightPaneState } from './RightDetailPanel';

export interface MessageUtilityModalsProps {
  editorRef: React.RefObject<RichMessageEditorHandle | null>;
  activeConv: ConversationSummary | null;
  conversations: ConversationSummary[];
  currentUserId: string | null;
  pickerOpen: boolean;
  setPickerOpen: (open: boolean) => void;
  newConvState: { open: boolean; mode: NewConversationDialogMode };
  setNewConvState: React.Dispatch<
    React.SetStateAction<{ open: boolean; mode: NewConversationDialogMode }>
  >;
  globalSearchState: { open: boolean; initialQuery: string };
  setGlobalSearchState: React.Dispatch<
    React.SetStateAction<{ open: boolean; initialQuery: string }>
  >;
  assetsHubState: { open: boolean; tab: ConversationAssetKind };
  setAssetsHubState: React.Dispatch<
    React.SetStateAction<{ open: boolean; tab: ConversationAssetKind }>
  >;
  shortcutsOpen: boolean;
  setShortcutsOpen: (open: boolean) => void;
  forwardTargets: MessageItem[];
  onCloseForwardDialog: () => void;
  onConfirmForward: (targetConversationIds: string[], comment?: string) => Promise<boolean>;
  taskSourceMsg: DisplayMessageItem | null;
  setTaskSourceMsg: (msg: DisplayMessageItem | null) => void;
  taskTitle: string;
  setTaskTitle: (title: string) => void;
  setRightPane: (pane: RightPaneState) => void;
  onSelectConversation: (conversationId: string) => void;
  onCreateConversation: (input: {
    kind: ConversationKind;
    title: string;
    projectId?: string;
    memberUserIds: string[];
  }) => Promise<boolean>;
  onConvertToTask: (msg: MessageItem, title: string) => Promise<string | null>;
  onSelectSearchHit: (hit: GlobalMessageSearchHit) => void;
  onPreviewFile: (ref: FileRef) => void;
  onOpenApp: (appId: string, route?: string) => void;
  onJumpToMessage: (conversationId: string, messageId: string, seq?: number) => void;
}

export function MessageUtilityModals({
  editorRef,
  activeConv,
  conversations,
  currentUserId,
  pickerOpen,
  setPickerOpen,
  newConvState,
  setNewConvState,
  globalSearchState,
  setGlobalSearchState,
  assetsHubState,
  setAssetsHubState,
  shortcutsOpen,
  setShortcutsOpen,
  forwardTargets,
  onCloseForwardDialog,
  onConfirmForward,
  taskSourceMsg,
  setTaskSourceMsg,
  taskTitle,
  setTaskTitle,
  setRightPane,
  onSelectConversation,
  onCreateConversation,
  onConvertToTask,
  onSelectSearchHit,
  onPreviewFile,
  onOpenApp,
  onJumpToMessage,
}: MessageUtilityModalsProps) {
  return (
    <>
      <GlobalSearchDialog
        open={globalSearchState.open}
        initialQuery={globalSearchState.initialQuery}
        onOpenChange={(open) =>
          setGlobalSearchState((prev) => ({
            open,
            initialQuery: open ? prev.initialQuery : '',
          }))
        }
        activeConversation={activeConv}
        onSelectHit={onSelectSearchHit}
      />
      <AssetsHubDialog
        open={assetsHubState.open}
        initialTab={assetsHubState.tab}
        onOpenChange={(open) => setAssetsHubState((prev) => ({ ...prev, open }))}
        activeConversation={activeConv}
        onPreviewFile={onPreviewFile}
        onOpenTask={(taskId, provider, route, sourceMessageId) => {
          if (provider === 'production.management') {
            onOpenApp('production.management', route || '/projects');
          } else {
            setRightPane({ kind: 'task', taskId, sourceMessageId });
          }
        }}
        onJumpToMessage={(cid, mid, seq) => onJumpToMessage(cid, mid, seq)}
      />
      <KeyboardShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
      <ResourcePickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        projectId={activeConv?.projectId ?? undefined}
        onSearch={searchResources}
        onSelect={(item) => {
          editorRef.current?.insertResource(item.ref);
          editorRef.current?.focus();
        }}
      />
      <NewConversationDialog
        open={newConvState.open}
        mode={newConvState.mode}
        onOpenChange={(open) =>
          setNewConvState((prev) => ({
            open,
            mode: open ? prev.mode : 'default',
          }))
        }
        currentUserId={currentUserId}
        conversations={conversations}
        onOpenExistingDirect={(cid) => {
          setRightPane(null);
          onSelectConversation(cid);
        }}
        onConfirm={async (input) => {
          const ok = await onCreateConversation(input);
          if (ok) {
            setRightPane(null);
            setNewConvState({ open: false, mode: 'default' });
          }
          return ok;
        }}
      />
      <ForwardMessagesDialog
        open={forwardTargets.length > 0}
        messages={forwardTargets}
        conversations={conversations}
        onClose={onCloseForwardDialog}
        onConfirm={onConfirmForward}
      />
      <CreateTaskFromMessageDialog
        open={Boolean(taskSourceMsg)}
        onOpenChange={(o) => !o && setTaskSourceMsg(null)}
        taskTitle={taskTitle}
        onTaskTitleChange={setTaskTitle}
        onConfirm={() => {
          if (!taskSourceMsg || !taskTitle.trim()) return;
          void onConvertToTask(taskSourceMsg, taskTitle).then((taskId) => {
            if (taskId) {
              const srcId = taskSourceMsg.id;
              setTaskSourceMsg(null);
              setTaskTitle('');
              setRightPane({ kind: 'task', taskId, sourceMessageId: srcId });
            }
          });
        }}
      />
    </>
  );
}
