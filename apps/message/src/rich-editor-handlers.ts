import type React from 'react';
import {
  parseFilesFromClipboardText,
  type BusinessResourceType,
  type FileRef,
} from '@swhi/system-contracts';
import type { ConversationMemberItem } from './api';
import type { ActiveMessagePopover } from './popover-types';
import type { SlashCommandDefinition } from './slash-commands';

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
    onUploadFiles?: (files: File[]) => void;
    onPasteFileRefs?: (refs: FileRef[], names: string[]) => void;
  }
): boolean {
  if (options.disabled) return false;
  const files = Array.from(e.clipboardData?.files ?? []);
  if (files.length > 0 && options.onUploadFiles) {
    e.preventDefault();
    e.stopPropagation();
    options.onUploadFiles(files);
    return true;
  }
  const text = e.clipboardData?.getData('text/plain') ?? '';
  const copiedFiles = options.onPasteFileRefs ? parseFilesFromClipboardText(text) : null;
  if (copiedFiles && copiedFiles.length > 0 && options.onPasteFileRefs) {
    e.preventDefault();
    e.stopPropagation();
    options.onPasteFileRefs(
      copiedFiles.map((item) => item.fileRef),
      copiedFiles.flatMap((item) => (item.name ? [item.name] : []))
    );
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
