import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  parseClipboardNodesFromText,
  parseFilesFromClipboardText,
  type FileRef,
} from '@swhi/system-contracts';
import type { ActiveClipboardDrag, WorkspaceClient } from '@swhi/system-sdk';
import { DropOverlay, isOverlayOpen, notify } from '@swhi/system-ui';
import { ClipboardPaste, Paperclip } from '@swhi/system-ui/icons';
import {
  MessageStageDragContext,
  dispatchComposerClipboardDrop,
  handleComposerDragOver,
  type MessageStageDragContextValue,
} from './rich-editor-handlers';
import { seedOptimisticFileClipboardMeta } from './useFileMetadataCache';

export interface MessageStageDropZoneProps {
  sdkRef: React.RefObject<WorkspaceClient | null>;
  sdkConnected: boolean;
  disabled: boolean;
  selectionMode?: boolean;
  conversationTitle?: string;
  allowAttachments: boolean;
  onUploadFiles: (files: File[]) => void;
  onPasteFileRefs: (refs: FileRef[], names: string[]) => void;
  onInsertText: (text: string) => void;
  children: React.ReactNode;
}

function isFocusedNonComposerControl(): boolean {
  if (typeof document === 'undefined') return false;
  const active = document.activeElement;
  if (!(active instanceof HTMLElement) || active.closest('.msg-editor')) {
    return false;
  }
  return (
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active.isContentEditable
  );
}

export function MessageStageDropZone({
  sdkRef,
  sdkConnected,
  disabled,
  selectionMode = false,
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
  const [nativeHoverKind, setNativeHoverKind] = useState<'file' | 'text' | null>(null);

  const dropHandlersRef = useRef({
    disabled,
    selectionMode,
    allowAttachments,
    onPasteFileRefs,
    onInsertText,
  });
  dropHandlersRef.current = {
    disabled,
    selectionMode,
    allowAttachments,
    onPasteFileRefs,
    onInsertText,
  };

  useEffect(() => {
    const sdk = sdkRef.current;
    if (!sdk || !sdkConnected) {
      setActiveClipboardDrag(null);
      return;
    }
    setActiveClipboardDrag(sdk.clipboard.getActiveDrag?.() ?? null);
    const unsubDrag = sdk.clipboard.onDragStateChange?.((state) => {
      if (state.active) {
        setActiveClipboardDrag(state);
      } else {
        setActiveClipboardDrag(null);
        setNativeHoverKind(null);
      }
    });
    const unsubPaste = sdk.clipboard.onPasteText?.((payload) => {
      setNativeHoverKind(null);
      setActiveClipboardDrag(null);
      const current = dropHandlersRef.current;
      const modalBlocking = isOverlayOpen();
      const allNodes = parseClipboardNodesFromText(payload.text);

      if (allNodes && allNodes.length > 0) {
        if (modalBlocking) {
          notify.info('请先关闭当前弹窗后再拖入或粘贴文件到会话');
          return true;
        }
        if (current.disabled) {
          notify.info('请先选择一个会话后再拖入或粘贴文件');
          return true;
        }
        if (current.selectionMode) {
          notify.info('当前处于多选模式，请先退出多选后再添加文件');
          return true;
        }
        if (!current.allowAttachments) {
          notify.info('编辑消息模式下暂不支持添加文件附件');
          return true;
        }
        const copiedFiles = parseFilesFromClipboardText(payload.text);
        if (copiedFiles && copiedFiles.length > 0) {
          seedOptimisticFileClipboardMeta(copiedFiles);
          current.onPasteFileRefs(
            copiedFiles.map((item) => item.fileRef),
            copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
          );
          return true;
        }
        notify.info('即时通讯暂不支持直接发送文件夹，请先在文件中心压缩为 ZIP 或选择具体文件');
        return true;
      }

      // Let @swhi/system-sdk paste directly into focused sidebar search inputs or open dialog forms!
      if (modalBlocking || isFocusedNonComposerControl()) {
        return false;
      }
      if (current.disabled) {
        notify.info('请先选择一个会话后再拖入或粘贴内容');
        return true;
      }
      if (current.selectionMode) {
        notify.info('当前处于多选模式，请先退出多选后再插入内容');
        return true;
      }
      current.onInsertText(payload.text);
      return true;
    });
    return () => {
      unsubDrag?.();
      unsubPaste?.();
    };
  }, [sdkRef, sdkConnected]);

  useEffect(() => {
    if (!nativeHoverKind) return;
    const clear = () => setNativeHoverKind(null);
    window.addEventListener('dragend', clear, { capture: true });
    window.addEventListener('drop', clear, { capture: true });
    return () => {
      window.removeEventListener('dragend', clear, { capture: true });
      window.removeEventListener('drop', clear, { capture: true });
    };
  }, [nativeHoverKind]);

  const completeClipboardDrop = useCallback(() => {
    setNativeHoverKind(null);
    setActiveClipboardDrag(null);
    void sdkRef.current?.clipboard.completeDrop?.();
  }, [sdkRef]);

  const ctxValue = useMemo<MessageStageDragContextValue>(
    () => ({ activeClipboardDrag, completeClipboardDrop }),
    [activeClipboardDrag, completeClipboardDrop]
  );

  const stageBlocked = disabled || selectionMode || isOverlayOpen();
  const pointerDragHoverKind: 'file' | 'text' | null =
    !stageBlocked && activeClipboardDrag
      ? activeClipboardDrag.kind === 'file-ref'
        ? allowAttachments
          ? 'file'
          : null
        : 'text'
      : null;
  const effectiveHoverKind = stageBlocked ? null : (nativeHoverKind ?? pointerDragHoverKind);

  const isFileOverlay = effectiveHoverKind === 'file';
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
            disabled: stageBlocked,
            allowAttachments,
            requireClipboardOrFilesOnly: true,
            activeClipboardDrag,
          });
          if (matched !== nativeHoverKind) {
            setNativeHoverKind(matched);
          }
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setNativeHoverKind(null);
        }}
        onDrop={(e) => {
          setNativeHoverKind(null);
          dispatchComposerClipboardDrop(e, {
            disabled: stageBlocked,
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
          open={!stageBlocked && effectiveHoverKind !== null}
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
