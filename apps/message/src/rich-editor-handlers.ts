import type React from 'react';
import {
  SWHI_CLIPBOARD_DRAG_MIME,
  parseFilesFromClipboardText,
  type BusinessResourceRef,
  type BusinessResourceType,
  type FileRef,
} from '@swhi/system-contracts';
import type { ConversationMemberItem } from './api';
import { toAnchorBox, type ActiveMessagePopover } from './popover-types';
import type { SlashCommandDefinition } from './slash-commands';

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
  const copiedFiles = text ? parseFilesFromClipboardText(text) : null;
  if (copiedFiles && copiedFiles.length > 0) {
    e.preventDefault();
    e.stopPropagation();
    if (allowAttachments && options.onPasteFileRefs) {
      options.onPasteFileRefs(
        copiedFiles.map((item) => item.fileRef),
        copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
      );
    }
    return true;
  }
  return false;
}

export function hasTransferClipboardPayload(
  dt: DataTransfer | null | undefined,
  options?: { requireClipboardOrFilesOnly?: boolean }
): boolean {
  if (!dt) return false;
  const types = Array.from(dt.types ?? []);
  if (types.includes('Files') || types.includes(SWHI_CLIPBOARD_DRAG_MIME)) {
    return true;
  }
  if (options?.requireClipboardOrFilesOnly) {
    return false;
  }
  return (
    types.includes('text/plain') ||
    types.includes('text/uri-list') ||
    (dt.files?.length ?? 0) > 0
  );
}

export function handleComposerDragOver(
  e: React.DragEvent,
  options?: { disabled?: boolean; requireClipboardOrFilesOnly?: boolean }
): void {
  if (options?.disabled) return;
  if (!hasTransferClipboardPayload(e.dataTransfer, options)) return;
  e.preventDefault();
  if (e.dataTransfer) {
    e.dataTransfer.dropEffect = 'copy';
  }
}

export function dispatchComposerClipboardDrop(
  e: React.DragEvent,
  options: {
    disabled?: boolean;
    allowAttachments?: boolean;
    requireClipboardOrFilesOnly?: boolean;
    onUploadFiles?: (files: File[]) => void;
    onPasteFileRefs?: (refs: FileRef[], names: string[]) => void;
    onInsertText?: (text: string) => void;
  }
): boolean {
  if (options.disabled || e.defaultPrevented) return false;
  const dt = e.dataTransfer;
  if (!dt) return false;

  const allowAttachments = options.allowAttachments !== false;
  const files = Array.from(dt.files ?? []);
  if (allowAttachments && files.length > 0 && options.onUploadFiles) {
    e.preventDefault();
    e.stopPropagation();
    options.onUploadFiles(files);
    return true;
  }

  if (
    options.requireClipboardOrFilesOnly &&
    !Array.from(dt.types ?? []).includes(SWHI_CLIPBOARD_DRAG_MIME)
  ) {
    return false;
  }

  const text = dt.getData('text/plain') || dt.getData('text/uri-list') || '';
  if (!text) return false;

  const copiedFiles =
    allowAttachments && options.onPasteFileRefs
      ? parseFilesFromClipboardText(text)
      : null;
  if (copiedFiles && copiedFiles.length > 0) {
    e.preventDefault();
    e.stopPropagation();
    options.onPasteFileRefs!(
      copiedFiles.map((item) => item.fileRef),
      copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
    );
    return true;
  }

  if (parseFilesFromClipboardText(text)) {
    e.preventDefault();
    e.stopPropagation();
    return true;
  }

  if (options.onInsertText) {
    e.preventDefault();
    e.stopPropagation();
    options.onInsertText(text);
    return true;
  }
  return false;
}

export function handleRichEditorKeyDown(
  e: React.KeyboardEvent,
  ctx: {
    composing: boolean;
    mentionOpen: boolean;
    slashOpen: boolean;
    candidates: readonly ConversationMemberItem[];
    slashCommands: readonly SlashCommandDefinition[];
    pickIndex: number;
    setPickIndex: React.Dispatch<React.SetStateAction<number>>;
    chooseMember: (member: ConversationMemberItem) => void;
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
        if (ctx.candidates[ctx.pickIndex]) ctx.chooseMember(ctx.candidates[ctx.pickIndex]!);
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
