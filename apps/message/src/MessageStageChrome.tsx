import React, { useEffect, useRef, useState } from 'react';
import type { BusinessResourceRef, FileRef, MessageItem, MessageSegment } from '@swhi/system-contracts';
import { Button, Empty } from '@swhi/system-ui';
import { MessageSquare, SquarePen } from '@swhi/system-ui/icons';
import type { DisplayMessageItem, MessageTimelineHandle } from './MessageTimeline';
import type { ActiveMessagePopover } from './popover-types';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import type { RightPaneState } from './RightDetailPanel';
import { parseTodoSlashSegments } from './slash-commands';
import type { CreateChatTaskPayload } from './CreateTaskDialog';

export function useIsWideSplitScreen(): boolean {
  const [isWide, setIsWide] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1280px)').matches
      : true
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia('(min-width: 1280px)');
    const onChange = (e: MediaQueryListEvent) => setIsWide(e.matches);
    setIsWide(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);
  return isWide;
}

export function MessageBootScreen({
  bootState,
  bootError,
  onReconnect,
}: {
  bootState: 'loading' | 'locked' | 'error';
  bootError: string | null;
  onReconnect: () => void;
}) {
  const statusLabel =
    bootState === 'loading'
      ? '正在建立安全会话...'
      : bootState === 'locked'
        ? '桌面已锁屏，请解锁后继续使用'
        : bootError || '无法连接即时通讯服务';

  return (
    <div className="flex h-full w-full items-center justify-center bg-background p-6 text-foreground">
      <div className="max-w-sm space-y-3 text-center">
        <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <MessageSquare className="size-5" />
        </div>
        <p className="text-control font-medium">{statusLabel}</p>
        {bootState !== 'loading' ? (
          <Button size="sm" onClick={onReconnect}>
            重新连接
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function MessageEmptyStage({ onCreateNew }: { onCreateNew: () => void }) {
  return (
    <Empty
      fill
      title="开始即时协作"
      detail="从左侧选择已有会话，发起新聊天，或按 ⌘K 快速检索"
      action={
        <Button size="sm" onClick={onCreateNew}>
          <SquarePen className="mr-1.5 size-4" />
          发起聊天
        </Button>
      }
    />
  );
}

export function useMessageOverlayDismissal(params: {
  activePopover: ActiveMessagePopover;
  setActivePopover: (next: ActiveMessagePopover) => void;
  editorRef: React.RefObject<RichMessageEditorHandle | null>;
  selectionMode: boolean;
  exitSelectionMode: () => void;
  hasEditingMessage: boolean;
  cancelEditingMessage: () => void;
  rightPane: RightPaneState;
  setRightPane: (next: RightPaneState) => void;
  hasReplyTarget: boolean;
  clearReplyTarget: () => void;
}) {
  const {
    activePopover,
    setActivePopover,
    editorRef,
    selectionMode,
    exitSelectionMode,
    hasEditingMessage,
    cancelEditingMessage,
    rightPane,
    setRightPane,
    hasReplyTarget,
    clearReplyTarget,
  } = params;

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!activePopover) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-message-popover]')) return;
      setActivePopover(null);
    };
    const onResize = () => {
      if (activePopover) setActivePopover(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activePopover) {
        e.preventDefault();
        const shouldRestoreEditor =
          activePopover.kind === 'mention' ||
          activePopover.kind === 'slash' ||
          activePopover.kind === 'emoji' ||
          activePopover.kind === 'tokenMenu';
        setActivePopover(null);
        if (shouldRestoreEditor) editorRef.current?.focus();
        return;
      }
      if (selectionMode) exitSelectionMode();
      else if (hasEditingMessage) cancelEditingMessage();
      else if (rightPane) setRightPane(null);
      else if (hasReplyTarget) clearReplyTarget();
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    activePopover,
    cancelEditingMessage,
    clearReplyTarget,
    editorRef,
    exitSelectionMode,
    hasEditingMessage,
    hasReplyTarget,
    rightPane,
    selectionMode,
    setActivePopover,
    setRightPane,
  ]);
}

export function useMessageStageEffects(params: {
  bootState: 'loading' | 'ready' | 'locked' | 'error';
  activeConvId: string | null;
  activeDraftSegments: MessageSegment[];
  editorSyncNonce: number;
  pendingJumpMsgId: string | null;
  activeMessages: readonly DisplayMessageItem[];
  clearPendingJumpMsgId: () => void;
  effectiveUnreadTotal: number;
  syncWindowTitle: (unreadTotal: number) => void;
  editorRef: React.RefObject<RichMessageEditorHandle | null>;
  timelineRef: React.RefObject<MessageTimelineHandle | null>;
  setActivePopover: (next: ActiveMessagePopover) => void;
  setShowScrollLatest: (show: boolean) => void;
}) {
  const {
    bootState,
    activeConvId,
    activeDraftSegments,
    editorSyncNonce,
    pendingJumpMsgId,
    activeMessages,
    clearPendingJumpMsgId,
    effectiveUnreadTotal,
    syncWindowTitle,
    editorRef,
    timelineRef,
    setActivePopover,
    setShowScrollLatest,
  } = params;

  useEffect(() => {
    if (!pendingJumpMsgId || activeMessages.length === 0) return;
    if (activeMessages.some((m) => m.id === pendingJumpMsgId)) {
      const targetId = pendingJumpMsgId;
      clearPendingJumpMsgId();
      window.requestAnimationFrame(() => timelineRef.current?.scrollToMessage(targetId));
    }
  }, [activeMessages, clearPendingJumpMsgId, pendingJumpMsgId, timelineRef]);

  useEffect(() => {
    document.title = effectiveUnreadTotal > 0 ? `(${effectiveUnreadTotal}) 即时通讯` : '即时通讯';
    syncWindowTitle(effectiveUnreadTotal);
  }, [effectiveUnreadTotal, syncWindowTitle]);

  const loadedConvRef = useRef<string | null>(null);
  const lastSyncNonceRef = useRef<number>(0);
  useEffect(() => {
    if (bootState !== 'ready') {
      loadedConvRef.current = null;
      setActivePopover(null);
      return;
    }
    if (!activeConvId) return;
    const convChanged = loadedConvRef.current !== activeConvId;
    const nonceChanged = lastSyncNonceRef.current !== editorSyncNonce;
    if (convChanged || nonceChanged) {
      loadedConvRef.current = activeConvId;
      lastSyncNonceRef.current = editorSyncNonce;
      editorRef.current?.loadSegments(activeDraftSegments);
      if (convChanged) setShowScrollLatest(false);
      if (nonceChanged) editorRef.current?.focus();
    }
  }, [
    activeConvId,
    activeDraftSegments,
    bootState,
    editorRef,
    editorSyncNonce,
    setActivePopover,
    setShowScrollLatest,
  ]);
}

export function submitComposerWithSlashSupport(params: {
  editingMessage: MessageItem | null;
  draftSegments: readonly MessageSegment[];
  submitEditMessage: () => Promise<unknown> | void;
  clearActiveDraft: () => void;
  openSlashTodoDialog: (opts?: { initialTitle?: string; initialAssigneeUserId?: string }) => void;
  handleCreateTodoMessage: (
    payload: CreateChatTaskPayload,
    opts?: { segments?: MessageSegment[]; clearDraft?: boolean }
  ) => Promise<unknown>;
  handleSend: () => boolean;
  editorRef: React.RefObject<RichMessageEditorHandle | null>;
}): void {
  const {
    editingMessage,
    draftSegments,
    submitEditMessage,
    clearActiveDraft,
    openSlashTodoDialog,
    handleCreateTodoMessage,
    handleSend,
    editorRef,
  } = params;
  if (editingMessage) {
    void submitEditMessage();
    return;
  }
  const todoCmd = parseTodoSlashSegments(draftSegments);
  if (todoCmd) {
    if (todoCmd.mode === 'empty') {
      clearActiveDraft();
      editorRef.current?.loadSegments([]);
      openSlashTodoDialog({ initialAssigneeUserId: todoCmd.assigneeUserId });
      return;
    }
    editorRef.current?.loadSegments([]);
    editorRef.current?.focus();
    void handleCreateTodoMessage(
      { title: todoCmd.title, priority: 'normal', assigneeUserId: todoCmd.assigneeUserId },
      { segments: todoCmd.displaySegments, clearDraft: true }
    );
    return;
  }
  if (handleSend()) {
    editorRef.current?.loadSegments([]);
    editorRef.current?.focus();
  }
}

export function inspectComposerResource(params: {
  resource: BusinessResourceRef;
  setRightPane: (next: RightPaneState) => void;
  openApp: (appId: string, route?: string) => void;
  previewFile: (ref: FileRef) => void;
}) {
  const { resource: r, setRightPane, openApp, previewFile } = params;
  if (r.type === 'user') return;
  if (r.type === 'task') {
    if (r.provider === 'production.management') {
      openApp('production.management', r.route || '/projects');
      return;
    }
    setRightPane({ kind: 'task', taskId: r.id });
    return;
  }
  if (r.type === 'project' || r.type === 'department') {
    openApp(
      'production.management',
      r.route || `/projects/${encodeURIComponent(r.projectId ?? r.id)}`
    );
    return;
  }
  if (r.type === 'file' || r.type === 'drawing' || r.type === 'submission') {
    const fRef: FileRef = r.versionId
      ? { v: 1, resourceId: r.id, revision: { mode: 'pinned', versionId: r.versionId } }
      : { v: 1, resourceId: r.id, revision: { mode: 'latest' } };
    previewFile(fRef);
  }
}
