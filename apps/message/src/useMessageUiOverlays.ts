import { useCallback, useState } from 'react';
import {
  MENTION_ALL_USER_ID,
  type BusinessResourceType,
  type ConversationAssetKind,
} from '@swhi/system-contracts';
import type { ConversationFilterTab } from './ConversationSidebar';
import type { NewConversationDialogMode } from './messageSpotlight';
import type { DisplayMessageItem } from './MessageTimeline';
import type { ActiveMessagePopover } from './popover-types';
import type { RightPaneState } from './RightDetailPanel';

export type TaskDialogState =
  | null
  | {
      mode: 'from-message';
      sourceMsg: DisplayMessageItem;
      initialTitle: string;
      initialAssigneeUserId?: string;
    }
  | {
      mode: 'slash-todo';
      initialTitle: string;
      initialAssigneeUserId?: string;
    };

export type ResourcePickerKind = 'task' | 'project' | 'app';

export function useMessageUiOverlays() {
  const [pickerKind, setPickerKind] = useState<ResourcePickerKind | null>(null);
  const [newConvState, setNewConvState] = useState<{
    open: boolean;
    mode: NewConversationDialogMode;
  }>({ open: false, mode: 'default' });
  const [globalSearchState, setGlobalSearchState] = useState<{
    open: boolean;
    initialQuery: string;
  }>({ open: false, initialQuery: '' });
  const [assetsHubState, setAssetsHubState] = useState<{
    open: boolean;
    tab: ConversationAssetKind;
  }>({ open: false, tab: 'files' });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsConvId, setSettingsConvId] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [filterTab, setFilterTab] = useState<ConversationFilterTab>('all');
  const [archivedOpen, setArchivedOpen] = useState(false);
  const [rightPane, setRightPane] = useState<RightPaneState>(null);
  const [showScrollLatest, setShowScrollLatest] = useState(false);
  const [taskDialogState, setTaskDialogState] = useState<TaskDialogState>(null);
  const [activePopover, setActivePopover] = useState<ActiveMessagePopover>(null);

  const openResourcePicker = useCallback((initialType: BusinessResourceType | 'all' = 'task') => {
    setActivePopover(null);
    const resolved: ResourcePickerKind =
      initialType === 'project' || initialType === 'app' ? initialType : 'task';
    setPickerKind(resolved);
  }, []);

  const closeResourcePicker = useCallback(() => {
    setPickerKind(null);
  }, []);

  const openConvertTaskDialog = useCallback((msg: DisplayMessageItem) => {
    setActivePopover(null);
    const mentionedUser = msg.mentions?.find(
      (m) => m.type === 'user' && m.id !== MENTION_ALL_USER_ID
    );
    setTaskDialogState({
      mode: 'from-message',
      sourceMsg: msg,
      initialTitle: (msg.body || '消息跟进任务').slice(0, 60),
      ...(mentionedUser ? { initialAssigneeUserId: mentionedUser.id } : {}),
    });
  }, []);

  const openSlashTodoDialog = useCallback(
    (opts?: { initialTitle?: string; initialAssigneeUserId?: string }) => {
      setActivePopover(null);
      setTaskDialogState({
        mode: 'slash-todo',
        initialTitle: opts?.initialTitle ?? '',
        ...(opts?.initialAssigneeUserId
          ? { initialAssigneeUserId: opts.initialAssigneeUserId }
          : {}),
      });
    },
    []
  );

  const closeTaskDialog = useCallback(() => {
    setTaskDialogState(null);
  }, []);

  const openNewConversation = useCallback((mode: NewConversationDialogMode = 'default') => {
    setActivePopover(null);
    setNewConvState({ open: true, mode });
  }, []);

  const closeNewConversation = useCallback(() => {
    setNewConvState({ open: false, mode: 'default' });
  }, []);

  const openGlobalSearch = useCallback((initialQuery = '') => {
    setActivePopover(null);
    setGlobalSearchState({ open: true, initialQuery });
  }, []);

  const closeGlobalSearch = useCallback(() => {
    setGlobalSearchState({ open: false, initialQuery: '' });
  }, []);

  const openAssetsHub = useCallback((tab: ConversationAssetKind = 'files') => {
    setActivePopover(null);
    setAssetsHubState({ open: true, tab });
  }, []);

  const closeAssetsHub = useCallback(() => {
    setAssetsHubState((prev) => ({ ...prev, open: false }));
  }, []);

  const openArchivedList = useCallback(() => {
    setActivePopover(null);
    setFilterTab('all');
    setSidebarSearch('');
    setArchivedOpen(true);
  }, []);

  const openShortcuts = useCallback(() => {
    setActivePopover(null);
    setShortcutsOpen(true);
  }, []);

  const closeShortcuts = useCallback(() => {
    setShortcutsOpen(false);
  }, []);

  const openConversationSettings = useCallback((conversationId: string) => {
    setActivePopover(null);
    setSettingsConvId(conversationId);
  }, []);

  const closeConversationSettings = useCallback(() => {
    setSettingsConvId(null);
  }, []);

  const togglePane = useCallback(
    (kind: 'members' | 'history' | 'files' | 'agents') => {
      setActivePopover(null);
      setRightPane((cur) => (cur?.kind === kind ? null : { kind }));
    },
    []
  );

  return {
    pickerKind,
    openResourcePicker,
    closeResourcePicker,
    newConvState,
    setNewConvState,
    globalSearchState,
    setGlobalSearchState,
    assetsHubState,
    setAssetsHubState,
    shortcutsOpen,
    setShortcutsOpen,
    settingsConvId,
    setSettingsConvId,
    sidebarSearch,
    setSidebarSearch,
    filterTab,
    setFilterTab,
    archivedOpen,
    setArchivedOpen,
    rightPane,
    setRightPane,
    showScrollLatest,
    setShowScrollLatest,
    taskDialogState,
    openConvertTaskDialog,
    openSlashTodoDialog,
    closeTaskDialog,
    activePopover,
    setActivePopover,
    openNewConversation,
    closeNewConversation,
    openGlobalSearch,
    closeGlobalSearch,
    openAssetsHub,
    closeAssetsHub,
    openArchivedList,
    openShortcuts,
    closeShortcuts,
    openConversationSettings,
    closeConversationSettings,
    togglePane,
  };
}
