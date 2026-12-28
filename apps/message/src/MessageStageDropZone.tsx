import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { FileRef } from '@swhi/system-contracts';
import type { ActiveClipboardDrag, WorkspaceClient } from '@swhi/system-sdk';
import { DropOverlay } from '@swhi/system-ui';
import { ClipboardPaste, Paperclip } from '@swhi/system-ui/icons';
import {
  dispatchComposerClipboardDrop,
  handleComposerDragOver,
} from './rich-editor-handlers';

export interface MessageStageDragContextValue {
  activeClipboardDrag: ActiveClipboardDrag | null;
  completeClipboardDrop: () => void;
}

const MessageStageDragContext = createContext<MessageStageDragContextValue>({
  activeClipboardDrag: null,
  completeClipboardDrop: () => {},
});

export function useMessageStageDragContext(): MessageStageDragContextValue {
  return useContext(MessageStageDragContext);
}

export interface MessageStageDropZoneProps {
  sdkRef: React.RefObject<WorkspaceClient | null>;
  sdkConnected: boolean;
  disabled: boolean;
  conversationTitle?: string;
  allowAttachments: boolean;
  onUploadFiles: (files: File[]) => void;
  onPasteFileRefs: (refs: FileRef[], names: string[]) => void;
  onInsertText: (text: string) => void;
  children: React.ReactNode;
}

export function MessageStageDropZone({
  sdkRef,
  sdkConnected,
  disabled,
  conversationTitle,
  allowAttachments,
  onUploadFiles,
  onPasteFileRefs,
  onInsertText,
  children,
}: MessageStageDropZoneProps) {
  const [activeClipboardDrag, setActiveClipboardDrag] = useState<ActiveClipboardDrag | null>(
    () => sdkRef.current?.clipboard.getActiveDrag?.() ?? null
  );
  const [hoverKind, setHoverKind] = useState<'file' | 'text' | null>(null);

  useEffect(() => {
    const sdk = sdkRef.current;
    if (!sdk || !sdkConnected) {
      setActiveClipboardDrag(null);
      return;
    }
    setActiveClipboardDrag(sdk.clipboard.getActiveDrag?.() ?? null);
    const unsub = sdk.clipboard.onDragStateChange?.((state) => {
      if (state.active) {
        setActiveClipboardDrag(state);
      } else {
        setActiveClipboardDrag(null);
        setHoverKind(null);
      }
    });
    return () => {
      unsub?.();
    };
  }, [sdkRef, sdkConnected]);

  useEffect(() => {
    if (!hoverKind) return;
    const clear = () => setHoverKind(null);
    window.addEventListener('dragend', clear, { capture: true });
    window.addEventListener('drop', clear, { capture: true });
    return () => {
      window.removeEventListener('dragend', clear, { capture: true });
      window.removeEventListener('drop', clear, { capture: true });
    };
  }, [hoverKind]);

  const completeClipboardDrop = useCallback(() => {
    setHoverKind(null);
    setActiveClipboardDrag(null);
    void sdkRef.current?.clipboard.completeDrop?.();
  }, [sdkRef]);

  const ctxValue = useMemo<MessageStageDragContextValue>(
    () => ({ activeClipboardDrag, completeClipboardDrop }),
    [activeClipboardDrag, completeClipboardDrop]
  );

  const isFileOverlay = hoverKind === 'file';
  const fileLabel =
    activeClipboardDrag?.kind === 'file-ref' && activeClipboardDrag.previewText
      ? `「${activeClipboardDrag.previewText}」`
      : '文件';

  return (
    <MessageStageDragContext.Provider value={ctxValue}>
      <div
        data-testid="message-stage-drop-zone"
        className="relative flex min-w-0 flex-1 flex-col"
        onDragOver={(e) => {
          const matched = handleComposerDragOver(e, {
            disabled,
            allowAttachments,
            requireClipboardOrFilesOnly: true,
            activeClipboardDrag,
          });
          if (matched !== hoverKind) {
            setHoverKind(matched);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setHoverKind(null);
        }}
        onDrop={(e) => {
          setHoverKind(null);
          dispatchComposerClipboardDrop(e, {
            disabled,
            allowAttachments,
            requireClipboardOrFilesOnly: true,
            activeClipboardDrag,
            onUploadFiles,
            onPasteFileRefs,
            onInsertText,
            onCompleteClipboardDrop: completeClipboardDrop,
          });
        }}
      >
        <DropOverlay
          open={!disabled && hoverKind !== null}
          icon={
            isFileOverlay ? (
              <Paperclip className="size-8" aria-hidden="true" />
            ) : (
              <ClipboardPaste className="size-8" aria-hidden="true" />
            )
          }
          title={
            isFileOverlay
              ? `松开鼠标即可添加${fileLabel}到${conversationTitle ? `「${conversationTitle}」` : '当前会话'}`
              : '松开鼠标即可插入内容到聊天输入框'
          }
          description={
            isFileOverlay
              ? '将像粘贴文件一样加入下方待发送附件栏，发送前可设置访问权限'
              : '将直接填入当前会话草稿并聚焦输入框'
          }
          testId="message-drop-overlay"
          className="z-30 m-3 rounded-2xl"
        />
        {children}
      </div>
    </MessageStageDragContext.Provider>
  );
}
