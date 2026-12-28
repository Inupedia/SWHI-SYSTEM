import { createContext, useContext } from 'react';
import type React from 'react';
import {
  SWHI_CLIPBOARD_DRAG_MIME,
  SWHI_CLIPBOARD_FILE_DRAG_MIME,
  parseClipboardNodesFromText,
  parseFilesFromClipboardText,
  type BusinessResourceRef,
  type BusinessResourceType,
  type FileRef,
} from '@swhi/system-contracts';
import type { ActiveClipboardDrag } from '@swhi/system-sdk';
import { notify } from '@swhi/system-ui';
import { toAnchorBox, type ActiveMessagePopover } from './popover-types';
import { findAdjacentTokenForDelete, type MentionCandidate } from './rich-editor-dom';
import { seedOptimisticFileClipboardMeta } from './useFileMetadataCache';
import type { SlashCommandDefinition } from './slash-commands';

export interface MessageStageDragContextValue {
  activeClipboardDrag: ActiveClipboardDrag | null;
  completeClipboardDrop: () => void;
}

export const MessageStageDragContext = createContext<MessageStageDragContextValue>({
  activeClipboardDrag: null,
  completeClipboardDrop: () => {},
});

export function useMessageStageDragContext(): MessageStageDragContextValue {
  return useContext(MessageStageDragContext);
}

export function handleRichEditorClick(
  e: React.MouseEvent<HTMLDivElement>,
  activePopover: ActiveMessagePopover,
  onSetPopover: (next: ActiveMessagePopover) => void,
  refreshMentionState: () => void
): void {
  const tokenEl = (e.target as HTMLElement).closest<HTMLElement>('[data-swhi-resource]');
  if (tokenEl?.dataset.swhiResource) {
    try {
      const resource = JSON.parse(tokenEl.dataset.swhiResource) as BusinessResourceRef;
      onSetPopover({
        kind: 'tokenMenu',
        anchor: toAnchorBox(tokenEl.getBoundingClientRect()),
        el: tokenEl,
        resource,
      });
      return;
    } catch {
      // ignore invalid dataset
    }
  }
  if (activePopover?.kind === 'tokenMenu') onSetPopover(null);
  refreshMentionState();
}

export function executeSlashCommandSelection(
  cmd: SlashCommandDefinition,
  range: Range | null,
  handlers: {
    insertCodeBlockAtRange: (r?: Range | null) => void;
    insertNodeAtRange: (payload: string, r?: Range | null) => void;
    onPickFiles?: () => void;
    onOpenResourcePicker?: (initialType?: BusinessResourceType | 'all') => void;
    onOpenSlashTodoDialog?: () => void;
  }
): void {
  if (cmd.id === 'code') {
    handlers.insertCodeBlockAtRange(range);
    return;
  }
  if (cmd.id === 'file') {
    if (range) handlers.insertNodeAtRange('', range);
    handlers.onPickFiles?.();
    return;
  }
  if (cmd.id === 'task' || cmd.id === 'app' || cmd.id === 'project') {
    if (range) handlers.insertNodeAtRange('', range);
    handlers.onOpenResourcePicker?.(cmd.id);
    return;
  }
  if (cmd.id === 'todo-dialog') {
    if (range) handlers.insertNodeAtRange('', range);
    handlers.onOpenSlashTodoDialog?.();
    return;
  }
  handlers.insertNodeAtRange('/todo ', range);
}

export function dispatchComposerClipboardPaste(
  e: React.ClipboardEvent,
  options: {
    disabled?: boolean;
    allowAttachments?: boolean;
    onUploadFiles?: (files: File[]) => void;
    onPasteFileRefs?: (refs: FileRef[], names: string[]) => void;
  }
): boolean {
  if (options.disabled) return false;
  const allowAttachments = options.allowAttachments !== false;
  const files = Array.from(e.clipboardData?.files ?? []);
  if (allowAttachments && files.length > 0 && options.onUploadFiles) {
    e.preventDefault();
    e.stopPropagation();
    options.onUploadFiles(files);
    return true;
  }
  const text = e.clipboardData?.getData('text/plain') ?? '';
  const allNodes = text ? parseClipboardNodesFromText(text) : null;
  if (allNodes && allNodes.length > 0) {
    e.preventDefault();
    e.stopPropagation();
    const copiedFiles = parseFilesFromClipboardText(text);
    if (allowAttachments && copiedFiles && copiedFiles.length > 0 && options.onPasteFileRefs) {
      seedOptimisticFileClipboardMeta(copiedFiles);
      options.onPasteFileRefs(
        copiedFiles.map((item) => item.fileRef),
        copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
      );
    }
    return true;
  }
  return false;
}

export function classifyIncomingMessageDrag(
  dt: DataTransfer | null | undefined,
  options?: {
    requireClipboardOrFilesOnly?: boolean;
    activeClipboardDrag?: ActiveClipboardDrag | null;
  }
): 'file' | 'text' | null {
  const activeDrag = options?.activeClipboardDrag;
  const types = Array.from(dt?.types ?? []);
  if (
    types.includes('Files') ||
    (dt?.files?.length ?? 0) > 0 ||
    types.includes(SWHI_CLIPBOARD_FILE_DRAG_MIME) ||
    activeDrag?.kind === 'file-ref'
  ) {
    return 'file';
  }
  if (types.includes(SWHI_CLIPBOARD_DRAG_MIME) || Boolean(activeDrag)) {
    return 'text';
  }
  if (options?.requireClipboardOrFilesOnly) {
    return null;
  }
  if (types.includes('text/plain') || types.includes('text/uri-list')) {
    return 'text';
  }
  return null;
}

export function hasTransferClipboardPayload(
  dt: DataTransfer | null | undefined,
  options?: {
    requireClipboardOrFilesOnly?: boolean;
    activeClipboardDrag?: ActiveClipboardDrag | null;
  }
): boolean {
  return classifyIncomingMessageDrag(dt, options) !== null;
}

export function handleComposerDragOver(
  e: React.DragEvent,
  options?: {
    disabled?: boolean;
    allowAttachments?: boolean;
    requireClipboardOrFilesOnly?: boolean;
    activeClipboardDrag?: ActiveClipboardDrag | null;
  }
): 'file' | 'text' | null {
  if (options?.disabled) return null;
  const kind = classifyIncomingMessageDrag(e.dataTransfer, options);
  if (!kind) return null;
  if (kind === 'file' && options?.allowAttachments === false) return null;
  e.preventDefault();
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'copy';
  }
  return kind;
}

export function dispatchComposerClipboardDrop(
  e: React.DragEvent,
  options: {
    disabled?: boolean;
    allowAttachments?: boolean;
    requireClipboardOrFilesOnly?: boolean;
    activeClipboardDrag?: ActiveClipboardDrag | null;
    onUploadFiles?: (files: File[]) => void;
    onPasteFileRefs?: (refs: FileRef[], names: string[]) => void;
    onInsertText?: (text: string) => void;
    onFolderDropRejected?: () => void;
    onCompleteClipboardDrop?: () => void;
  }
): boolean {
  if (options.disabled || e.defaultPrevented) return false;
  const dt = e.dataTransfer;
  const activeDrag = options.activeClipboardDrag;
  if (!dt && !activeDrag) return false;

  const allowAttachments = options.allowAttachments !== false;
  const files = Array.from(dt?.files ?? []);
  if (allowAttachments && files.length > 0 && options.onUploadFiles) {
    e.preventDefault();
    e.stopPropagation();
    options.onUploadFiles(files);
    return true;
  }

  const fromClipboardDrag =
    Boolean(activeDrag) ||
    Array.from(dt?.types ?? []).some(
      (t) => t === SWHI_CLIPBOARD_DRAG_MIME || t === SWHI_CLIPBOARD_FILE_DRAG_MIME
    );

  const rawFromDt = dt?.getData('text/plain') || dt?.getData('text/uri-list') || '';
  const text = rawFromDt || activeDrag?.text || '';
  if (!text) return false;

  const allNodes = parseClipboardNodesFromText(text);
  if (allNodes && allNodes.length > 0) {
    e.preventDefault();
    e.stopPropagation();
    const copiedFiles = parseFilesFromClipboardText(text);
    if (allowAttachments && copiedFiles && copiedFiles.length > 0 && options.onPasteFileRefs) {
      seedOptimisticFileClipboardMeta(copiedFiles);
      options.onPasteFileRefs(
        copiedFiles.map((item) => item.fileRef),
        copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
      );
    } else if (allowAttachments && allNodes.every((n) => n.nodeKind === 'folder')) {
      if (options.onFolderDropRejected) {
        options.onFolderDropRejected();
      } else {
        notify.info('即时通讯暂不支持直接发送文件夹，请先在文件中心压缩为 ZIP 或选择具体文件');
      }
    }
    if (fromClipboardDrag) options.onCompleteClipboardDrop?.();
    return true;
  }

  if (options.requireClipboardOrFilesOnly && !fromClipboardDrag) {
    return false;
  }

  if (options.onInsertText) {
    e.preventDefault();
    e.stopPropagation();
    options.onInsertText(text);
    if (fromClipboardDrag) options.onCompleteClipboardDrop?.();
    return true;
  }
  return false;
}

export function handleEditorTwoStepDelete(
  e: React.KeyboardEvent,
  backward: boolean,
  params: {
    ed: HTMLElement | null;
    range: Range | null;
    armedTokenRef: React.MutableRefObject<HTMLElement | null>;
    activePopoverKind?: string;
    onSetPopover: (next: ActiveMessagePopover) => void;
    removeTokenEl: (el: HTMLElement) => void;
  }
): boolean {
  const { ed, range, armedTokenRef, activePopoverKind, onSetPopover, removeTokenEl } = params;
  if (!ed || !range) return false;
  if (armedTokenRef.current && ed.contains(armedTokenRef.current)) {
    e.preventDefault();
    removeTokenEl(armedTokenRef.current);
    return true;
  }
  const el = findAdjacentTokenForDelete(ed, range, backward);
  if (!el) return false;
  e.preventDefault();
  if (activePopoverKind === 'mention') onSetPopover(null);
  armedTokenRef.current = el;
  el.classList.add('msg-token-armed');
  return true;
}

export function handleRichEditorKeyDown(
  e: React.KeyboardEvent,
  ctx: {
    composing: boolean;
    mentionOpen: boolean;
    slashOpen: boolean;
    candidates: readonly MentionCandidate[];
    slashCommands: readonly SlashCommandDefinition[];
    pickIndex: number;
    setPickIndex: React.Dispatch<React.SetStateAction<number>>;
    chooseCandidate: (candidate: MentionCandidate) => void;
    chooseSlashCommand: (cmd: SlashCommandDefinition) => void;
    onSetPopover: (next: ActiveMessagePopover) => void;
    handleTwoStepDelete: (e: React.KeyboardEvent, backward: boolean) => boolean;
    armedToken: HTMLElement | null;
    editorEl: HTMLElement | null;
    removeTokenEl: (el: HTMLElement) => void;
    insertNodeAtRange: (text: string) => void;
    refreshMentionState: () => void;
    onSubmit: () => void;
    editingToken: boolean;
    disarmToken: () => void;
  }
): void {
  if (e.nativeEvent.isComposing || ctx.composing || e.keyCode === 229) return;
  if (ctx.mentionOpen || ctx.slashOpen) {
    const listLen = ctx.mentionOpen ? ctx.candidates.length : ctx.slashCommands.length;
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && listLen > 0) {
      e.preventDefault();
      ctx.setPickIndex((prev) => (prev + (e.key === 'ArrowDown' ? 1 : -1) + listLen) % listLen);
      return;
    }
    if ((e.key === 'Enter' && !e.shiftKey) || (e.key === 'Tab' && listLen > 0)) {
      e.preventDefault();
      if (ctx.mentionOpen) {
        if (ctx.candidates[ctx.pickIndex]) ctx.chooseCandidate(ctx.candidates[ctx.pickIndex]!);
        else ctx.onSetPopover(null);
      } else if (ctx.slashCommands[ctx.pickIndex]) {
        ctx.chooseSlashCommand(ctx.slashCommands[ctx.pickIndex]!);
      } else {
        ctx.onSetPopover(null);
      }
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      ctx.onSetPopover(null);
      return;
    }
  }
  if ((e.key === 'Backspace' || e.key === 'Delete') && ctx.handleTwoStepDelete(e, e.key === 'Backspace')) {
    return;
  }
  if (
    ctx.armedToken &&
    ctx.editorEl?.contains(ctx.armedToken) &&
    e.key.length === 1 &&
    !e.ctrlKey &&
    !e.metaKey &&
    !e.altKey
  ) {
    e.preventDefault();
    ctx.removeTokenEl(ctx.armedToken);
    ctx.insertNodeAtRange(e.key);
    ctx.refreshMentionState();
    return;
  }
  if (e.key === 'Enter') {
    e.preventDefault();
    if (e.shiftKey) {
      if (ctx.mentionOpen) ctx.onSetPopover(null);
      ctx.insertNodeAtRange('\n');
    } else {
      ctx.onSubmit();
    }
    return;
  }
  if (e.key === 'Escape') {
    if (ctx.editingToken) {
      e.stopPropagation();
      ctx.onSetPopover(null);
    } else if (ctx.armedToken) {
      e.stopPropagation();
      ctx.disarmToken();
    }
  }
}
