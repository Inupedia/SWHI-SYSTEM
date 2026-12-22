import React, { useEffect, useRef } from 'react';
import type { BusinessResourceRef, FileRef, MessageSegment } from '@swhi/system-contracts';
import { Button } from '@swhi/system-ui';
import { MessageSquare, SquarePen } from '@swhi/system-ui/icons';
import type { ConversationMemberItem } from './api';
import type { DisplayMessageItem, MessageTimelineHandle } from './MessageTimeline';
import type { ActiveMessagePopover, AnchorBox } from './popover-types';
import type { RichMessageEditorHandle } from './RichMessageEditor';
import type { RightPaneState } from './RightDetailPanel';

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
    <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
      <div className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-muted/80 text-muted-foreground">
        <MessageSquare className="size-7" />
      </div>
      <h2 className="text-section-title font-semibold text-foreground">开始即时协作</h2>
      <p className="mt-1.5 max-w-xs text-supporting text-muted-foreground">
        从左侧选择已有会话，或发起新的私聊、项目群与部门群
      </p>
      <Button size="sm" className="mt-5" onClick={onCreateNew}>
        <SquarePen className="mr-1.5 size-4" />
        发起聊天
      </Button>
    </div>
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

export function inspectComposerResource(params: {
  resource: BusinessResourceRef;
  anchor: AnchorBox;
  activeMembers: readonly ConversationMemberItem[];
  setActivePopover: (next: ActiveMessagePopover) => void;
  setRightPane: (next: RightPaneState) => void;
  openApp: (appId: string, route?: string) => void;
  previewFile: (ref: FileRef) => void;
}) {
  const {
    resource: r,
    anchor,
    activeMembers,
    setActivePopover,
    setRightPane,
    openApp,
    previewFile,
  } = params;
  if (r.type === 'user') {
    const member = activeMembers.find((m) => m.userId === r.id);
    setActivePopover({
      kind: 'contactCard',
      anchor,
      user: {
        id: r.id,
        label: member?.displayName || r.label || r.id,
        subtitle: member?.subtitle,
      },
    });
    return;
  }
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
