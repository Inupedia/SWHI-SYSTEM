import React, { useCallback, useState } from 'react';
import { parseFilesFromClipboardText, type FileRef } from '@swhi/system-contracts';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuTrigger,
  notify,
} from '@swhi/system-ui';
import {
  CheckSquare,
  ClipboardPaste,
  Code2,
  Copy,
  Eraser,
  Scissors,
} from '@swhi/system-ui/icons';

export interface RichEditorContextMenuProps {
  disabled: boolean;
  disableSlashCommands: boolean;
  editorRef: React.RefObject<HTMLDivElement | null>;
  lastRangeRef: React.MutableRefObject<Range | null>;
  onInsertText: (text: string) => void;
  onInsertCodeBlock: () => void;
  onEmitChange: () => void;
  onRefreshState: () => void;
  onPasteFileRefs?: (refs: FileRef[], names: string[]) => void;
  onUploadFiles?: (files: File[]) => void;
  children: React.ReactNode;
}

export function RichEditorContextMenu({
  disabled,
  disableSlashCommands,
  editorRef,
  lastRangeRef,
  onInsertText,
  onInsertCodeBlock,
  onEmitChange,
  onRefreshState,
  onPasteFileRefs,
  onUploadFiles,
  children,
}: RichEditorContextMenuProps) {
  const [menuState, setMenuState] = useState({ hasSelection: false, hasContent: false });

  const captureEditorState = useCallback(() => {
    const ed = editorRef.current;
    if (!ed) return;
    const sel = window.getSelection();
    let hasSelection = false;
    if (sel && sel.rangeCount > 0) {
      const r = sel.getRangeAt(0);
      if (ed.contains(r.commonAncestorContainer)) {
        lastRangeRef.current = r.cloneRange();
        hasSelection = !r.collapsed;
      }
    }
    const hasContent = Boolean(ed.textContent?.trim() || ed.querySelector('[data-swhi-resource], [data-swhi-emoji]'));
    setMenuState({ hasSelection, hasContent });
  }, [editorRef, lastRangeRef]);

  const getSelectedText = useCallback((): string => {
    const r = lastRangeRef.current;
    const ed = editorRef.current;
    if (!r || !ed || !ed.contains(r.commonAncestorContainer) || r.collapsed) return '';
    return r.toString();
  }, [editorRef, lastRangeRef]);

  const writeClipboardText = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      // Fallback below
    }
    try {
      return document.execCommand('copy');
    } catch {
      return false;
    }
  };

  const handleCopy = async () => {
    const text = getSelectedText();
    if (!text) return;
    const ok = await writeClipboardText(text);
    if (!ok) notify.info('无法访问剪贴板，请使用 Ctrl/Cmd+C 复制');
  };

  const handleCut = async () => {
    const r = lastRangeRef.current;
    const ed = editorRef.current;
    if (!r || !ed || !ed.contains(r.commonAncestorContainer) || r.collapsed) return;
    const text = r.toString();
    await writeClipboardText(text);
    r.deleteContents();
    r.collapse(true);
    const sel = window.getSelection();
    if (sel) {
      ed.focus({ preventScroll: true });
      sel.removeAllRanges();
      sel.addRange(r);
    }
    lastRangeRef.current = r.cloneRange();
    onEmitChange();
    onRefreshState();
  };

  const handlePaste = async () => {
    const ed = editorRef.current;
    if (!ed || disabled) return;
    try {
      if (!disableSlashCommands && onUploadFiles && typeof navigator.clipboard?.read === 'function') {
        const items = await navigator.clipboard.read();
        const files: File[] = [];
        for (const item of items) {
          const imageType = item.types.find((t) => t.startsWith('image/'));
          if (imageType) {
            const blob = await item.getType(imageType);
            const ext = imageType.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png';
            files.push(new File([blob], `clipboard-${Date.now()}.${ext}`, { type: imageType }));
          }
        }
        if (files.length > 0) {
          onUploadFiles(files);
          return;
        }
      }
    } catch {
      // Fall back to readText
    }

    try {
      if (typeof navigator.clipboard?.readText !== 'function') {
        notify.info('当前环境不支持右键读取剪贴板，请按 Ctrl/Cmd+V 粘贴');
        return;
      }
      const text = await navigator.clipboard.readText();
      if (!text) return;
      const copiedFiles =
        !disableSlashCommands && onPasteFileRefs ? parseFilesFromClipboardText(text) : null;
      if (copiedFiles && copiedFiles.length > 0 && onPasteFileRefs) {
        onPasteFileRefs(
          copiedFiles.map((item) => item.fileRef),
          copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
        );
        return;
      }
      onInsertText(text);
      onRefreshState();
    } catch {
      notify.info('浏览器限制右键读取剪贴板，请按 Ctrl/Cmd+V 粘贴');
    }
  };

  const handleSelectAll = () => {
    const ed = editorRef.current;
    const sel = window.getSelection();
    if (!ed || !sel) return;
    const range = document.createRange();
    range.selectNodeContents(ed);
    ed.focus({ preventScroll: true });
    sel.removeAllRanges();
    sel.addRange(range);
    lastRangeRef.current = range.cloneRange();
  };

  const handleClear = () => {
    const ed = editorRef.current;
    if (!ed) return;
    ed.replaceChildren();
    lastRangeRef.current = null;
    ed.focus({ preventScroll: true });
    onEmitChange();
    onRefreshState();
  };

  if (disabled) return <>{children}</>;

  return (
    <ContextMenu onOpenChange={(open) => { if (open) captureEditorState(); }}>
      <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
      <ContextMenuContent className="w-48" data-testid="composer-context-menu">
        <ContextMenuItem
          disabled={!menuState.hasSelection}
          onSelect={() => void handleCut()}
          className="gap-2"
        >
          <Scissors className="size-3.5" />
          剪切
          <ContextMenuShortcut>Ctrl/Cmd+X</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!menuState.hasSelection}
          onSelect={() => void handleCopy()}
          className="gap-2"
        >
          <Copy className="size-3.5" />
          复制
          <ContextMenuShortcut>Ctrl/Cmd+C</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onSelect={() => void handlePaste()} className="gap-2">
          <ClipboardPaste className="size-3.5" />
          粘贴
          <ContextMenuShortcut>Ctrl/Cmd+V</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem
          disabled={!menuState.hasContent}
          onSelect={handleSelectAll}
          className="gap-2"
        >
          <CheckSquare className="size-3.5" />
          全选
          <ContextMenuShortcut>Ctrl/Cmd+A</ContextMenuShortcut>
        </ContextMenuItem>
        {!disableSlashCommands || menuState.hasContent ? <ContextMenuSeparator /> : null}
        {!disableSlashCommands ? (
          <ContextMenuItem onSelect={onInsertCodeBlock} className="gap-2">
            <Code2 className="size-3.5" />
            插入代码块
          </ContextMenuItem>
        ) : null}
        {menuState.hasContent ? (
          <ContextMenuItem
            onSelect={handleClear}
            className="gap-2 text-danger focus:bg-danger-soft focus:text-danger"
          >
            <Eraser className="size-3.5" />
            清空输入
          </ContextMenuItem>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
