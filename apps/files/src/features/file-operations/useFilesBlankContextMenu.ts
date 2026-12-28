import { useEffect, useRef } from 'react';
import {
  parseClipboardNodesFromText,
  type FileClipboardEntry,
  type FileNode,
} from '@swhi/system-contracts';
import {
  registerContextMenuResolver,
  type ResolverContextMenuEntry,
} from '@swhi/system-sdk';
import type { FilesViewMode } from '../../app/useFilesWorkspace';
import type { Directory } from '../navigator/useFilesNavigation';
import type { FileDestination } from './DestinationDialog';
import type { FileClipboard } from './useFileOperations';

const EXCLUDED_BLANK_MENU_SELECTOR = [
  '[data-file-item="true"]',
  '[data-local-item="true"]',
  '[data-slot="scroll-area-scrollbar"]',
  'thead',
  'button',
  'a[href]',
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[role="menuitem"]',
  '[role="menu"]',
  '[role="dialog"]',
  '[role="alertdialog"]',
].join(', ');

export interface FilesBlankContextMenuInput {
  readonly section: Directory;
  readonly hostConnected?: boolean;
  readonly hasReferenceView: boolean;
  readonly needsRemoteAuth: boolean;
  readonly canWriteHere: boolean;
  readonly currentDestination: FileDestination | null;
  readonly clipboard: FileClipboard | null;
  readonly viewMode: FilesViewMode;
  readonly itemCount: number;
  readonly selectionCount: number;
  readonly inPickerMode: boolean;
  readonly pickerAllowsMultiple: boolean;
  readonly hasLocalMount: boolean;
  readonly purgeableTrashNodes: FileNode[];
  onClearSelection?: () => void;
  onNewFolder: () => void;
  onUploadFile: () => void;
  onUploadDirectory: () => void;
  onPasteInAppClipboard: (clipboard: FileClipboard, destination: FileDestination) => void;
  onCopyCrossAppEntries?: (
    entries: readonly FileClipboardEntry[],
    destination: FileDestination
  ) => void;
  onOpenSystemClipboard?: () => void;
  onSelectAll?: () => void;
  onChangeViewMode: (mode: FilesViewMode) => void;
  onRefresh: () => void;
  onConnectLocalDirectory?: () => void;
  onEmptyTrash?: (nodes: FileNode[]) => void;
  onNotify?: (message: string) => void;
}

/**
 * Registers the declarative `@swhi/system-sdk` right-click resolver for blank areas inside
 * `[data-files-stage="true"]` (covering both `<NodesBrowser>` whitespace and empty-folder
 * `<Empty fill>` regions), routed automatically to Host RPC in `apps/system` or `SystemUIProvider`
 * in standalone / component-test mode.
 */
export function useFilesBlankContextMenu(input: FilesBlankContextMenuInput): void {
  const latestRef = useRef(input);
  latestRef.current = input;

  useEffect(() => {
    return registerContextMenuResolver(({ target }) => {
      const state = latestRef.current;
      if (state.hasReferenceView || state.needsRemoteAuth) return null;

      const el = target instanceof Element ? target : null;
      if (!el || !el.closest('[data-files-stage="true"]')) return null;
      if (el.closest(EXCLUDED_BLANK_MENU_SELECTOR)) return null;

      if (state.selectionCount > 0 && !state.inPickerMode) {
        state.onClearSelection?.();
      }

      const items: ResolverContextMenuEntry[] = [];

      if (state.section.kind === 'local') {
        if (!state.hasLocalMount && state.onConnectLocalDirectory) {
          items.push({
            id: 'files:connect-local-dir',
            label: '关联本地文件夹…',
            icon: 'folder-plus',
            onSelect: () => state.onConnectLocalDirectory?.(),
          });
        }
        items.push({
          id: 'files:refresh-local',
          label: '刷新当前目录',
          icon: 'refresh',
          onSelect: () => state.onRefresh(),
        });
        return items;
      }

      const writableDestination =
        state.canWriteHere && state.currentDestination ? state.currentDestination : null;

      if (writableDestination) {
        items.push(
          {
            id: 'files:new-folder',
            label: '新建文件夹',
            icon: 'folder-plus',
            onSelect: () => state.onNewFolder(),
          },
          {
            id: 'files:upload-file',
            label: '上传文件…',
            icon: 'upload',
            onSelect: () => state.onUploadFile(),
          }
        );
        if (!state.inPickerMode) {
          items.push({
            id: 'files:upload-directory',
            label: '上传文件夹…',
            icon: 'folder-up',
            onSelect: () => state.onUploadDirectory(),
          });
        }

        const hasLocalClipboard = Boolean(state.clipboard && state.clipboard.items.length > 0);
        const inHostIframe =
          Boolean(state.hostConnected) ||
          (typeof window !== 'undefined' && window.parent && window.parent !== window);
        const canReadStandaloneClipboard =
          !inHostIframe &&
          typeof navigator !== 'undefined' &&
          typeof navigator.clipboard?.readText === 'function';

        if (!state.inPickerMode) {
          if (hasLocalClipboard || canReadStandaloneClipboard) {
            items.push({
              id: 'files:paste-here',
              label: '粘贴到此目录',
              icon: 'paste',
              shortcut: '⌘V',
              onSelect: async () => {
                const latest = latestRef.current;
                const dest = latest.currentDestination;
                if (!dest || !latest.canWriteHere) return;
                if (latest.clipboard && latest.clipboard.items.length > 0) {
                  latest.onPasteInAppClipboard(latest.clipboard, dest);
                  return;
                }
                if (
                  latest.onCopyCrossAppEntries &&
                  typeof navigator !== 'undefined' &&
                  typeof navigator.clipboard?.readText === 'function'
                ) {
                  try {
                    const text = await navigator.clipboard.readText();
                    const parsed = text ? parseClipboardNodesFromText(text) : null;
                    if (parsed && parsed.length > 0) {
                      latest.onCopyCrossAppEntries(parsed, dest);
                      return;
                    }
                  } catch {
                    // Fall through to helpful toast
                  }
                }
                latest.onNotify?.('剪贴板中暂无可粘贴的文件');
              },
            });
          } else if (inHostIframe && state.onOpenSystemClipboard) {
            // Cross-origin iframes intentionally omit `clipboard-read`; route directly to Host Clipboard Shelf (`⌥⇧V`)
            items.push({
              id: 'files:open-clipboard-shelf',
              label: '从系统粘贴板粘贴…',
              icon: 'clipboard-list',
              shortcut: '⌥⇧V',
              onSelect: () => latestRef.current.onOpenSystemClipboard?.(),
            });
          }
        }
      }

      if (
        state.section.kind === 'smart' &&
        state.section.view === 'trash' &&
        state.purgeableTrashNodes.length > 0 &&
        state.onEmptyTrash
      ) {
        if (items.length > 0) items.push({ kind: 'separator', id: 'files:sep-trash' });
        items.push({
          id: 'files:empty-trash',
          label: '清空回收站…',
          icon: 'trash',
          tone: 'destructive',
          onSelect: () => state.onEmptyTrash?.(state.purgeableTrashNodes),
        });
      }

      if (items.length > 0) {
        items.push({ kind: 'separator', id: 'files:sep-browse' });
      }

      const canSelectAll =
        Boolean(state.onSelectAll) &&
        state.itemCount > 0 &&
        (!state.inPickerMode || state.pickerAllowsMultiple);

      if (state.onSelectAll && (!state.inPickerMode || state.pickerAllowsMultiple)) {
        items.push({
          id: 'files:select-all',
          label: '全选',
          icon: 'select-all',
          shortcut: '⌘A',
          disabled: !canSelectAll,
          onSelect: () => state.onSelectAll?.(),
        });
      }

      items.push(
        {
          kind: 'submenu',
          id: 'files:view-mode',
          label: '查看方式',
          icon: state.viewMode === 'grid' ? 'grid' : 'list',
          children: [
            {
              id: 'files:view-list',
              label: '列表视图',
              icon: 'list',
              checked: state.viewMode === 'list',
              onSelect: () => state.onChangeViewMode('list'),
            },
            {
              id: 'files:view-grid',
              label: '图标视图',
              icon: 'grid',
              checked: state.viewMode === 'grid',
              onSelect: () => state.onChangeViewMode('grid'),
            },
          ],
        },
        {
          id: 'files:refresh',
          label: '刷新当前目录',
          icon: 'refresh',
          onSelect: () => state.onRefresh(),
        }
      );

      return items;
    });
  }, []);
}
